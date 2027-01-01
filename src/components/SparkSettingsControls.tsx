import React from 'react';
import { computePaperDimensions } from '../studio/magic';
import { computeCenterOutBurnRadius } from '../studio/magicBurn';
import {
  BLOOM_EMBER_BRIGHTNESS_MAX,
  BLOOM_EMBER_BRIGHTNESS_MIN,
  BLOOM_EMBER_SHARE_SCALE_MAX,
  EMBER_CANDLE_GLOW_MAX,
  EMBER_RANGE_CM_MAX,
  EMBER_RANGE_CM_MIN,
  EMBER_RANGE_RADII,
  EMBER_SIZE_MAX,
  EMBER_SIZE_MIN,
  EMBER_TRAIL_MAX,
  SPARK_AMOUNT_MAX,
  SPARK_LIFE_MAX,
  SPARK_LIFE_MIN,
  SPARK_SPEED_MAX,
  SPARK_SPEED_MIN,
  computeHotEmberShare,
  computeSparkBurstCount,
} from '../studio/magicSparks';
import { computeFineSparkCount } from '../studio/fineSparks';
import { DEFAULT_STUDIO_STATE } from '../studio/presets';
import type { SparkSettings } from '../studio/sparkSettings';
import type { MagicSettings } from '../studio/types';
import { NumericSlider } from './NumericSlider';
import { MiniToggle } from './panelControls';

const MAGIC_DEFAULTS = DEFAULT_STUDIO_STATE.magic;

/** Flash and sparks: for the magic tab, and for a single spark cue of a camera animation. */
export const SparkSettingsControls: React.FC<{
  /** The circle the automatic range follows. */
  magic: MagicSettings;
  sparks: SparkSettings;
  /** Keeps the ids apart when several sets are on the page. */
  idPrefix?: string;
  disabled?: boolean;
  onChange: (patch: Partial<SparkSettings>) => void;
}> = ({ magic, sparks, idPrefix = '', disabled = false, onChange }) => {
  const autoEmberRangeCm = Math.min(
    EMBER_RANGE_CM_MAX,
    Math.max(EMBER_RANGE_CM_MIN, Math.round(computeCenterOutBurnRadius(magic) * computePaperDimensions(magic.paperSize).depth * EMBER_RANGE_RADII * 100)),
  );
  const emberRangeAuto = !((sparks.emberRangeCm ?? 0) > 0);
  return (
    <>
      <NumericSlider
        id={`${idPrefix}slider-flash-strength`}
        label="閃光の強さ"
        size="md"
        decimals={2}
        defaultValue={MAGIC_DEFAULTS.flashStrength}
        value={sparks.flashStrength ?? 1}
        min={0}
        max={3}
        step={0.05}
        disabled={disabled}
        onChange={(v) => onChange({ flashStrength: v })}
      />
      <NumericSlider
        id={`${idPrefix}slider-flash-size`}
        label="閃光の大きさ"
        size="md"
        decimals={2}
        unit="倍"
        defaultValue={MAGIC_DEFAULTS.flashSize}
        value={sparks.flashSize ?? 1}
        min={0.3}
        max={2.5}
        step={0.05}
        disabled={disabled}
        onChange={(v) => onChange({ flashSize: v })}
      />
      <NumericSlider
        id={`${idPrefix}slider-spark-amount`}
        label="火の粉の量"
        note={`${sparks.emberFineEnabled === true ? computeFineSparkCount(sparks.sparkAmount) : computeSparkBurstCount(sparks.sparkAmount)}個`}
        size="md"
        decimals={2}
        unit="倍"
        defaultValue={MAGIC_DEFAULTS.sparkAmount}
        value={sparks.sparkAmount ?? 1}
        min={0}
        max={SPARK_AMOUNT_MAX}
        step={0.05}
        disabled={disabled}
        onChange={(v) => onChange({ sparkAmount: v })}
      />
      <NumericSlider
        id={`${idPrefix}slider-spark-speed`}
        label="火花の速さ"
        size="md"
        decimals={2}
        unit="倍"
        ends={['スロー', '速い']}
        logScale
        defaultValue={MAGIC_DEFAULTS.sparkSpeed}
        value={sparks.sparkSpeed ?? 1}
        min={SPARK_SPEED_MIN}
        max={SPARK_SPEED_MAX}
        step={0.05}
        disabled={disabled}
        onChange={(v) => onChange({ sparkSpeed: v })}
      />
      <NumericSlider
        id={`${idPrefix}slider-spark-life`}
        label="火花の寿命"
        size="md"
        decimals={2}
        unit="倍"
        ends={['短い', '長い']}
        logScale
        defaultValue={MAGIC_DEFAULTS.sparkLife}
        value={sparks.sparkLife ?? 1}
        min={SPARK_LIFE_MIN}
        max={SPARK_LIFE_MAX}
        step={0.05}
        disabled={disabled}
        onChange={(v) => onChange({ sparkLife: v })}
      />
      <MiniToggle
        id={`${idPrefix}toggle-ember-range-auto`}
        label="火花の範囲を魔法陣に合わせる"
        description="オフにすると、下のスライダーで好きな広さにできます"
        checked={emberRangeAuto}
        onChange={(v) => onChange({ emberRangeCm: v ? 0 : autoEmberRangeCm })}
      />
      <NumericSlider
        id={`${idPrefix}slider-ember-range`}
        label="火花の範囲（半径）"
        size="md"
        decimals={1}
        unit="cm"
        note={emberRangeAuto ? '自動' : undefined}
        ends={['狭い', '広い']}
        logScale
        muted={emberRangeAuto}
        defaultValue={autoEmberRangeCm}
        value={emberRangeAuto ? autoEmberRangeCm : (sparks.emberRangeCm ?? 0)}
        min={EMBER_RANGE_CM_MIN}
        max={EMBER_RANGE_CM_MAX}
        step={0.1}
        disabled={disabled}
        onChange={(v) => onChange({ emberRangeCm: v })}
      />
      <NumericSlider
        id={`${idPrefix}slider-ember-size`}
        label="火の粉の大きさ"
        size="md"
        decimals={2}
        unit="倍"
        defaultValue={MAGIC_DEFAULTS.emberSize}
        value={sparks.emberSize ?? 1}
        min={EMBER_SIZE_MIN}
        max={EMBER_SIZE_MAX}
        step={0.05}
        disabled={disabled}
        onChange={(v) => onChange({ emberSize: v })}
      />
      <NumericSlider
        id={`${idPrefix}slider-bloom-ember-brightness`}
        label="ブルームの明るさ"
        size="md"
        decimals={1}
        unit="倍"
        defaultValue={MAGIC_DEFAULTS.bloomEmberBrightness}
        value={sparks.bloomEmberBrightness ?? 7}
        min={BLOOM_EMBER_BRIGHTNESS_MIN}
        max={BLOOM_EMBER_BRIGHTNESS_MAX}
        step={0.5}
        disabled={disabled}
        onChange={(v) => onChange({ bloomEmberBrightness: v })}
      />
      <NumericSlider
        id={`${idPrefix}slider-bloom-ember-share`}
        label="ブルームの割合"
        note={`${Math.round(computeHotEmberShare(sparks.sparkAmount, sparks.bloomEmberShare) * 100)}%`}
        size="md"
        decimals={2}
        unit="倍"
        defaultValue={MAGIC_DEFAULTS.bloomEmberShare}
        value={sparks.bloomEmberShare ?? 1}
        min={0}
        max={BLOOM_EMBER_SHARE_SCALE_MAX}
        step={0.05}
        disabled={disabled}
        onChange={(v) => onChange({ bloomEmberShare: v })}
      />
      <MiniToggle
        id={`${idPrefix}toggle-ember-fine`}
        label="繊細な火花にする"
        description="細い火花が勢いよく散り、途中ではじけて枝分かれし、金色から赤へ冷めて消えます（「線の火花」より優先）"
        checked={sparks.emberFineEnabled === true}
        onChange={(v) => onChange({ emberFineEnabled: v })}
      />
      {sparks.emberFineEnabled === true && (
        <NumericSlider
          id={`${idPrefix}slider-ember-fine-float`}
          label="宙を舞う割合"
          note="0%：はじけ散る　100%：全部が舞う"
          size="md"
          decimals={0}
          unit="%"
          defaultValue={(MAGIC_DEFAULTS.emberFineFloat ?? 0) * 100}
          value={Math.round((sparks.emberFineFloat ?? 0) * 100)}
          min={0}
          max={100}
          step={5}
          disabled={disabled}
          onChange={(v) => onChange({ emberFineFloat: v / 100 })}
        />
      )}
      <MiniToggle
        id={`${idPrefix}toggle-ember-streak`}
        label="線の火花にする"
        description="丸い火の粉の代わりに、細く明るい筋の火花が速く散ってすぐ消えます"
        checked={sparks.emberStreakEnabled === true}
        onChange={(v) => onChange({ emberStreakEnabled: v })}
      />
      <MiniToggle
        id={`${idPrefix}toggle-ember-rim`}
        label="火の粉のまわりを少し暗くする"
        description="芯のまわりの薄い暗い縁。明るい紙の上（真上から）で見やすくなります"
        checked={sparks.emberRimEnabled !== false}
        onChange={(v) => onChange({ emberRimEnabled: v })}
      />
      <MiniToggle
        id={`${idPrefix}toggle-ember-spread`}
        label="広い範囲から生まれる"
        description="オフにすると魔法陣の中心の一点から生まれます"
        checked={sparks.emberSpreadEnabled !== false}
        onChange={(v) => onChange({ emberSpreadEnabled: v })}
      />
      <MiniToggle
        id={`${idPrefix}toggle-ember-stagger`}
        label="時間差で現れる"
        description="1回分の火の粉が約0.35秒かけて少しずつ現れます"
        checked={sparks.emberStaggerEnabled !== false}
        onChange={(v) => onChange({ emberStaggerEnabled: v })}
      />
      <MiniToggle
        id={`${idPrefix}toggle-ember-pop`}
        label="生まれた直後に一瞬強く光る"
        description="出た直後の約0.3秒だけ明るくなります"
        checked={sparks.emberPopEnabled === true}
        onChange={(v) => onChange({ emberPopEnabled: v })}
      />
      <NumericSlider
        id={`${idPrefix}slider-ember-trail`}
        label="火の粉の尾の長さ"
        size="md"
        decimals={2}
        unit="倍"
        defaultValue={MAGIC_DEFAULTS.emberTrail}
        value={sparks.emberTrail ?? 1}
        min={0}
        max={EMBER_TRAIL_MAX}
        step={0.05}
        disabled={disabled}
        onChange={(v) => onChange({ emberTrail: v })}
      />
      <MiniToggle
        id={`${idPrefix}toggle-ember-depth`}
        label="手前の火の粉をボケさせる"
        description="カメラに近い粒は大きく柔らかく、奥の粒は小さくくっきり"
        checked={sparks.emberDepthEnabled !== false}
        onChange={(v) => onChange({ emberDepthEnabled: v })}
      />
      <NumericSlider
        id={`${idPrefix}slider-ember-candle-glow`}
        label="蝋燭への映り込み"
        size="md"
        decimals={2}
        unit="倍"
        defaultValue={MAGIC_DEFAULTS.emberCandleGlow}
        value={sparks.emberCandleGlow ?? 1}
        min={0}
        max={EMBER_CANDLE_GLOW_MAX}
        step={0.05}
        disabled={disabled}
        onChange={(v) => onChange({ emberCandleGlow: v })}
      />
    </>
  );
};
