import * as THREE from 'three';
import { computeCircleSpinPivotUv, computeExportSpinAngle } from '../studio/magicSpin';
import JSZip from 'jszip';
import { computeCenterOutBurnRadius, directionToShaderCode } from '../studio/magicBurn';
import { resolveMagicBurnPalette } from '../studio/magicBurnPalette';
import {
  MAGIC_SHEET_ASPECT,
  computeCameraFrustum,
  computeExportDimensions,
  computeExportTotalFrames,
  computeFrameProgress,
  detectWebmAlphaSupport,
  generateExportFileName,
} from '../studio/magicExport';
import type {
  MagicExportConfig,
  MagicExportProgressState,
} from '../studio/magicExportTypes';
import type { MagicSettings } from '../studio/types';
import {
  applyMagicBurnPalette,
  attachMagicBurnShader,
  createMagicBurnShaderUniforms,
  getCircleTextureSpan,
} from './RitualPaperRig';

export interface MagicExportMaps {
  circleMap: THREE.Texture | null;
  emissiveMaskMap: THREE.Texture | null;
  normalMap?: THREE.Texture | null;
}

const FULLSCREEN_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const BRIGHT_PASS_FRAG = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D tScene;
  uniform float uThreshold;
  uniform float uKnee;
  uniform float uBloomGain;

  void main() {
    vec4 tex = texture2D(tScene, vUv);
    vec3 premul = tex.rgb * tex.a;
    float brightness = max(premul.r, max(premul.g, premul.b));
    float soft = clamp(brightness - uThreshold + uKnee, 0.0, 2.0 * uKnee);
    soft = (soft * soft) / max(0.0001, 4.0 * uKnee);
    float contrib = max(soft, brightness - uThreshold) / max(brightness, 0.0001);
    gl_FragColor = vec4(premul * contrib * uBloomGain, 1.0);
  }
`;

const BLUR_FRAG = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D tInput;
  uniform vec2 uTexelStep;

  void main() {
    vec3 sum = texture2D(tInput, vUv).rgb * 0.227027;
    sum += texture2D(tInput, vUv + uTexelStep * 1.384615).rgb * 0.316216;
    sum += texture2D(tInput, vUv - uTexelStep * 1.384615).rgb * 0.316216;
    sum += texture2D(tInput, vUv + uTexelStep * 3.230769).rgb * 0.070270;
    sum += texture2D(tInput, vUv - uTexelStep * 3.230769).rgb * 0.070270;
    gl_FragColor = vec4(sum, 1.0);
  }
`;

const ALPHA_COMPOSITE_FRAG = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D tScene;
  uniform sampler2D tBloomHalf;
  uniform sampler2D tBloomQuarter;
  uniform float uBloomStrength;
  uniform float uExposure;

  vec3 acesFilmic(vec3 x) {
    float a = 2.51;
    float b = 0.03;
    float c = 2.43;
    float d = 0.59;
    float e = 0.14;
    return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
  }

  vec3 linearToSRGB(vec3 c) {
    vec3 lo = c * 12.92;
    vec3 hi = 1.055 * pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055;
    return mix(lo, hi, step(vec3(0.0031308), c));
  }

  void main() {
    vec4 base = texture2D(tScene, vUv);
    vec3 bloomHalf = texture2D(tBloomHalf, vUv).rgb;
    vec3 bloomQuarter = texture2D(tBloomQuarter, vUv).rgb;
    vec3 bloom = (bloomHalf * 0.55 + bloomQuarter * 0.78) * uBloomStrength;

    vec3 linearPremul = base.rgb * base.a + bloom;
    vec3 mapped = acesFilmic(linearPremul * uExposure);
    vec3 srgbPremul = linearToSRGB(clamp(mapped, 0.0, 1.0));

    float bloomPeak = max(bloom.r, max(bloom.g, bloom.b));
    float bloomAlpha = clamp(1.0 - exp(-bloomPeak * 1.45), 0.0, 1.0);
    float outAlpha = clamp(base.a + bloomAlpha * (1.0 - base.a), 0.0, 1.0);

    float maxCh = max(srgbPremul.r, max(srgbPremul.g, srgbPremul.b));
    outAlpha = max(outAlpha, maxCh);

    if (outAlpha <= 0.001) {
      gl_FragColor = vec4(0.0);
    } else {
      gl_FragColor = vec4(min(srgbPremul, vec3(outAlpha)), outAlpha);
    }
  }
`;

export class MagicExportEngine {
  private isCancelled = false;

  public cancel(): void {
    this.isCancelled = true;
  }

  public async export(
    config: MagicExportConfig,
    magicSettings: MagicSettings,
    maps: MagicExportMaps,
    onProgress: (state: MagicExportProgressState) => void,
  ): Promise<MagicExportProgressState> {
    this.isCancelled = false;
    const startTime = performance.now();
    const dimensions = computeExportDimensions(config);
    const totalFrames = computeExportTotalFrames(config.durationSec, config.fps);
    const outputFileName = generateExportFileName(config);

    if (!maps.circleMap || !maps.emissiveMaskMap) {
      const errState: MagicExportProgressState = {
        phase: 'error',
        currentFrame: 0,
        totalFrames,
        percent: 0,
        elapsedSec: 0,
        estimatedRemainingSec: 0,
        outputBlob: null,
        outputFileName,
        outputFileSizeBytes: 0,
        errorMessage: '魔法陣テクスチャの準備ができていません。',
      };
      onProgress(errState);
      return errState;
    }

    if (config.format === 'webm') {
      const cap = detectWebmAlphaSupport();
      if (!cap.supported || !cap.mimeType) {
        const errState: MagicExportProgressState = {
          phase: 'error',
          currentFrame: 0,
          totalFrames,
          percent: 0,
          elapsedSec: 0,
          estimatedRemainingSec: 0,
          outputBlob: null,
          outputFileName,
          outputFileSizeBytes: 0,
          errorMessage: cap.noteJa,
        };
        onProgress(errState);
        return errState;
      }
    }

    // 1. Offscreen Canvas & WebGLRenderer with premultiplied alpha transparency
    const canvas = document.createElement('canvas');
    canvas.width = dimensions.width;
    canvas.height = dimensions.height;

    const renderer = new THREE.WebGLRenderer({
      canvas,
      alpha: true,
      antialias: true,
      premultipliedAlpha: true,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.setPixelRatio(1);
    renderer.setSize(dimensions.width, dimensions.height);
    renderer.setClearColor(0x000000, 0);

    // 2. Isolated Offscreen Scene (no paper, no desk, no classroom, no background)
    const scene = new THREE.Scene();
    scene.background = null;

    const ambientLight = new THREE.AmbientLight(0xffffff, 2.0);
    const dirLight = new THREE.DirectionalLight(0xffffff, 1.35);
    dirLight.position.set(0, 0.35, 5);
    scene.add(ambientLight);
    scene.add(dirLight);

    // 3. Orthographic Camera with Margin Framing covering the full 14:9 sheet
    const planeH = 0.288;
    const planeW = planeH * MAGIC_SHEET_ASPECT; // 0.448
    const frustum = computeCameraFrustum(
      dimensions.width,
      dimensions.height,
      config.marginPercent,
      MAGIC_SHEET_ASPECT,
    );
    const camWidth = frustum.camWidth * planeH;
    const camHeight = frustum.camHeight * planeH;

    const camera = new THREE.OrthographicCamera(
      -camWidth / 2,
      camWidth / 2,
      camHeight / 2,
      -camHeight / 2,
      0.1,
      20,
    );
    camera.position.set(0, 0, 5);
    camera.lookAt(0, 0, 0);

    // 4. Magic Circle Mesh & Material sharing exact GLSL Burn Away shader
    const uniforms = createMagicBurnShaderUniforms();
    const material = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: magicSettings.circleOpacity,
      roughness: Math.min(1, magicSettings.paperRoughness + 0.04),
      metalness: 0.03,
      emissive: new THREE.Color(magicSettings.glowColor),
      emissiveIntensity: magicSettings.circleGlowEnabled
        ? magicSettings.glowIntensity
        : 0,
      depthWrite: false,
    });

    material.map = maps.circleMap;
    material.emissiveMap = maps.emissiveMaskMap;
    if (maps.normalMap) {
      material.normalMap = maps.normalMap;
      material.normalScale.set(
        0.35 + magicSettings.paperRoughness * 0.45,
        0.35 + magicSettings.paperRoughness * 0.45,
      );
    }

    attachMagicBurnShader(material, uniforms, `magic-export-${Date.now()}`);

    const geometry = new THREE.PlaneGeometry(planeW, planeH);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(0, 0, 0);
    scene.add(mesh);

    // 5. Alpha-Preserving HDR Bloom + ACES Composite Render Targets
    const msaaSamples = renderer.capabilities.isWebGL2
      ? Math.min(4, renderer.capabilities.maxSamples || 0)
      : 0;
    const sceneRT = new THREE.WebGLRenderTarget(
      dimensions.width,
      dimensions.height,
      {
        type: THREE.HalfFloatType,
        format: THREE.RGBAFormat,
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        depthBuffer: false,
        stencilBuffer: false,
        samples: msaaSamples,
      },
    );

    const halfW = Math.max(2, Math.floor(dimensions.width / 2));
    const halfH = Math.max(2, Math.floor(dimensions.height / 2));
    const quarterW = Math.max(2, Math.floor(dimensions.width / 4));
    const quarterH = Math.max(2, Math.floor(dimensions.height / 4));

    const rtOpts: THREE.RenderTargetOptions = {
      type: THREE.HalfFloatType,
      format: THREE.RGBAFormat,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
      stencilBuffer: false,
    };
    const bloomHalfA = new THREE.WebGLRenderTarget(halfW, halfH, rtOpts);
    const bloomHalfB = new THREE.WebGLRenderTarget(halfW, halfH, rtOpts);
    const bloomQuarterA = new THREE.WebGLRenderTarget(quarterW, quarterH, rtOpts);
    const bloomQuarterB = new THREE.WebGLRenderTarget(quarterW, quarterH, rtOpts);

    const postScene = new THREE.Scene();
    const postCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const quadGeo = new THREE.PlaneGeometry(2, 2);

    const brightMat = new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: BRIGHT_PASS_FRAG,
      uniforms: {
        tScene: { value: sceneRT.texture },
        uThreshold: { value: 0.42 },
        uKnee: { value: 0.32 },
        uBloomGain: { value: 1.0 },
      },
      depthTest: false,
      depthWrite: false,
      blending: THREE.NoBlending,
    });

    const blurMat = new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: BLUR_FRAG,
      uniforms: {
        tInput: { value: null },
        uTexelStep: { value: new THREE.Vector2(1 / halfW, 0) },
      },
      depthTest: false,
      depthWrite: false,
      blending: THREE.NoBlending,
    });

    const compMat = new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: ALPHA_COMPOSITE_FRAG,
      uniforms: {
        tScene: { value: sceneRT.texture },
        tBloomHalf: { value: bloomHalfA.texture },
        tBloomQuarter: { value: bloomQuarterA.texture },
        uBloomStrength: { value: 0.0 },
        uExposure: { value: 1.12 },
      },
      depthTest: false,
      depthWrite: false,
      blending: THREE.NoBlending,
    });

    const quadMesh = new THREE.Mesh(quadGeo, compMat);
    postScene.add(quadMesh);

    // Circle spin on the appear timeline: the same analytic spin track as the live preview
    // (ease in, set speed, ease out to rest at the appear completion in 'stop' mode).
    const spinPivot = computeCircleSpinPivotUv(magicSettings);
    uniforms.uCircleSpinPivot.value.set(spinPivot.x, spinPivot.y);
    uniforms.uCircleTexSpan.value = getCircleTextureSpan(maps.circleMap);

    const renderAlphaFrame = (progress: number, time: number) => {
      uniforms.uCircleSpinAngle.value = computeExportSpinAngle(config, magicSettings, time);
      uniforms.uBurnProgress.value = progress;
      uniforms.uBurnAction.value = config.action === 'disappear' ? 1.0 : 0.0;
      applyMagicBurnPalette(uniforms, resolveMagicBurnPalette(magicSettings.burnColor, config.action));
      uniforms.uBurnDir.value = directionToShaderCode(magicSettings.burnDirection);
      uniforms.uBurnRadius.value = computeCenterOutBurnRadius(magicSettings);
      uniforms.uBurnEdgeWidth.value = magicSettings.burnEdgeWidth;
      uniforms.uBurnIrregularity.value = magicSettings.burnIrregularity;
      uniforms.uBurnTime.value = time;
      uniforms.uBurnGlowEnabled.value = magicSettings.burnGlowEnabled ? 1.0 : 0.0;
      uniforms.uCircleGlowEnabled.value = magicSettings.circleGlowEnabled ? 1.0 : 0.0;

      if (!magicSettings.circleGlowEnabled) {
        material.emissiveIntensity = 0;
      } else if (magicSettings.animationEnabled && magicSettings.glowIntensity > 0.005) {
        const pulse =
          1.0 +
          0.16 * Math.sin(time * 2.1) +
          0.07 * Math.sin(time * 4.7 + 0.9);
        material.emissiveIntensity = magicSettings.glowIntensity * pulse;
      } else {
        material.emissiveIntensity = magicSettings.glowIntensity;
      }

      // Pass 1: Render isolated magic circle into HDR RGBA scene target
      renderer.setRenderTarget(sceneRT);
      renderer.setClearColor(0x000000, 0);
      renderer.clear(true, false, false);
      renderer.render(scene, camera);

      const bloomActive =
        config.haloSpread > 0.01 &&
        (magicSettings.burnGlowEnabled ||
          (magicSettings.circleGlowEnabled && magicSettings.glowIntensity > 0.01));

      if (bloomActive) {
        // Pass 2: Bright-pass extraction onto Half-Res target
        brightMat.uniforms.tScene.value = sceneRT.texture;
        brightMat.uniforms.uBloomGain.value = 0.8 + config.haloSpread * 0.7;
        quadMesh.material = brightMat;
        renderer.setRenderTarget(bloomHalfA);
        renderer.clear(true, false, false);
        renderer.render(postScene, postCamera);

        // Pass 3: Half-Res Separable Blur (H -> V)
        const halfSpread = 1.0 + config.haloSpread * 1.25;
        quadMesh.material = blurMat;
        blurMat.uniforms.tInput.value = bloomHalfA.texture;
        blurMat.uniforms.uTexelStep.value.set(halfSpread / halfW, 0);
        renderer.setRenderTarget(bloomHalfB);
        renderer.clear(true, false, false);
        renderer.render(postScene, postCamera);

        blurMat.uniforms.tInput.value = bloomHalfB.texture;
        blurMat.uniforms.uTexelStep.value.set(0, halfSpread / halfH);
        renderer.setRenderTarget(bloomHalfA);
        renderer.clear(true, false, false);
        renderer.render(postScene, postCamera);

        // Pass 4: Quarter-Res Wide Halo Blur (H -> V -> H -> V)
        const qSpread = 1.4 + config.haloSpread * 2.0;
        blurMat.uniforms.tInput.value = bloomHalfA.texture;
        blurMat.uniforms.uTexelStep.value.set(qSpread / quarterW, 0);
        renderer.setRenderTarget(bloomQuarterB);
        renderer.clear(true, false, false);
        renderer.render(postScene, postCamera);

        blurMat.uniforms.tInput.value = bloomQuarterB.texture;
        blurMat.uniforms.uTexelStep.value.set(0, qSpread / quarterH);
        renderer.setRenderTarget(bloomQuarterA);
        renderer.clear(true, false, false);
        renderer.render(postScene, postCamera);

        blurMat.uniforms.tInput.value = bloomQuarterA.texture;
        blurMat.uniforms.uTexelStep.value.set((qSpread * 1.35) / quarterW, 0);
        renderer.setRenderTarget(bloomQuarterB);
        renderer.clear(true, false, false);
        renderer.render(postScene, postCamera);

        blurMat.uniforms.tInput.value = bloomQuarterB.texture;
        blurMat.uniforms.uTexelStep.value.set(0, (qSpread * 1.35) / quarterH);
        renderer.setRenderTarget(bloomQuarterA);
        renderer.clear(true, false, false);
        renderer.render(postScene, postCamera);

        compMat.uniforms.uBloomStrength.value = 0.25 + config.haloSpread * 0.85;
      } else {
        compMat.uniforms.uBloomStrength.value = 0.0;
      }

      // Pass 5: Alpha-Preserving ACES Filmic + sRGB Composite to Screen Canvas
      quadMesh.material = compMat;
      renderer.setRenderTarget(null);
      renderer.setClearColor(0x000000, 0);
      renderer.clear(true, false, false);
      renderer.render(postScene, postCamera);
    };

    onProgress({
      phase: 'rendering',
      currentFrame: 0,
      totalFrames,
      percent: 0,
      elapsedSec: 0,
      estimatedRemainingSec: 0,
      outputBlob: null,
      outputFileName,
      outputFileSizeBytes: 0,
    });

    try {
      if (config.format === 'webm') {
        return await this.exportWebM(
          renderAlphaFrame,
          canvas,
          config,
          totalFrames,
          outputFileName,
          startTime,
          onProgress,
        );
      }
      return await this.exportPngZip(
        renderAlphaFrame,
        canvas,
        config,
        totalFrames,
        outputFileName,
        startTime,
        onProgress,
      );
    } finally {
      geometry.dispose();
      material.dispose();
      quadGeo.dispose();
      brightMat.dispose();
      blurMat.dispose();
      compMat.dispose();
      sceneRT.dispose();
      bloomHalfA.dispose();
      bloomHalfB.dispose();
      bloomQuarterA.dispose();
      bloomQuarterB.dispose();
      renderer.dispose();
    }
  }

  private async exportPngZip(
    renderAlphaFrame: (progress: number, time: number) => void,
    canvas: HTMLCanvasElement,
    config: MagicExportConfig,
    totalFrames: number,
    outputFileName: string,
    startTime: number,
    onProgress: (state: MagicExportProgressState) => void,
  ): Promise<MagicExportProgressState> {
    const zip = new JSZip();

    for (let frame = 0; frame < totalFrames; frame++) {
      if (this.isCancelled) {
        const cancelledState: MagicExportProgressState = {
          phase: 'cancelled',
          currentFrame: frame,
          totalFrames,
          percent: Math.round((frame / totalFrames) * 100),
          elapsedSec: (performance.now() - startTime) / 1000,
          estimatedRemainingSec: 0,
          outputBlob: null,
          outputFileName,
          outputFileSizeBytes: 0,
        };
        onProgress(cancelledState);
        return cancelledState;
      }

      const progress = computeFrameProgress(
        frame,
        totalFrames,
        config.startProgress,
        config.endProgress,
      );
      const time = frame / config.fps;

      renderAlphaFrame(progress, time);

      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((b) => resolve(b), 'image/png'),
      );

      if (blob) {
        const frameIndexStr = String(frame + 1).padStart(4, '0');
        zip.file(`frame_${frameIndexStr}.png`, blob);
      }

      const current = frame + 1;
      const percent = Math.round((current / totalFrames) * 85);
      const elapsed = (performance.now() - startTime) / 1000;
      const avgSecPerFrame = elapsed / current;
      const remainingSec = avgSecPerFrame * (totalFrames - current);

      onProgress({
        phase: 'rendering',
        currentFrame: current,
        totalFrames,
        percent,
        elapsedSec: elapsed,
        estimatedRemainingSec: remainingSec,
        outputBlob: null,
        outputFileName,
        outputFileSizeBytes: 0,
      });

      await new Promise((resolve) => setTimeout(resolve, 0));
    }

    if (this.isCancelled) {
      const cancelledState: MagicExportProgressState = {
        phase: 'cancelled',
        currentFrame: totalFrames,
        totalFrames,
        percent: 85,
        elapsedSec: (performance.now() - startTime) / 1000,
        estimatedRemainingSec: 0,
        outputBlob: null,
        outputFileName,
        outputFileSizeBytes: 0,
      };
      onProgress(cancelledState);
      return cancelledState;
    }

    onProgress({
      phase: 'zipping',
      currentFrame: totalFrames,
      totalFrames,
      percent: 88,
      elapsedSec: (performance.now() - startTime) / 1000,
      estimatedRemainingSec: 2,
      outputBlob: null,
      outputFileName,
      outputFileSizeBytes: 0,
    });

    const zipBlob = await zip.generateAsync(
      {
        type: 'blob',
        compression: 'DEFLATE',
        compressionOptions: { level: 6 },
      },
      (meta: { percent: number }) => {
        const zipPercent = Math.round(88 + (meta.percent / 100) * 11);
        onProgress({
          phase: 'zipping',
          currentFrame: totalFrames,
          totalFrames,
          percent: zipPercent,
          elapsedSec: (performance.now() - startTime) / 1000,
          estimatedRemainingSec: 1,
          outputBlob: null,
          outputFileName,
          outputFileSizeBytes: 0,
        });
      },
    );

    const completedState: MagicExportProgressState = {
      phase: 'completed',
      currentFrame: totalFrames,
      totalFrames,
      percent: 100,
      elapsedSec: (performance.now() - startTime) / 1000,
      estimatedRemainingSec: 0,
      outputBlob: zipBlob,
      outputFileName,
      outputFileSizeBytes: zipBlob.size,
    };
    onProgress(completedState);
    return completedState;
  }

  private async exportWebM(
    renderAlphaFrame: (progress: number, time: number) => void,
    canvas: HTMLCanvasElement,
    config: MagicExportConfig,
    totalFrames: number,
    outputFileName: string,
    startTime: number,
    onProgress: (state: MagicExportProgressState) => void,
  ): Promise<MagicExportProgressState> {
    const cap = detectWebmAlphaSupport();
    if (!cap.supported || !cap.mimeType) {
      throw new Error(cap.noteJa);
    }

    const stream = canvas.captureStream(config.fps);
    const chunks: Blob[] = [];
    const recorder = new MediaRecorder(stream, {
      mimeType: cap.mimeType,
      videoBitsPerSecond: 16000000,
    });

    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) {
        chunks.push(e.data);
      }
    };

    const stopPromise = new Promise<void>((resolve) => {
      recorder.onstop = () => resolve();
    });

    recorder.start();
    const frameIntervalMs = 1000 / config.fps;

    try {
      for (let frame = 0; frame < totalFrames; frame++) {
        if (this.isCancelled) {
          if (recorder.state !== 'inactive') {
            recorder.stop();
            await stopPromise;
          }
          const cancelledState: MagicExportProgressState = {
            phase: 'cancelled',
            currentFrame: frame,
            totalFrames,
            percent: Math.round((frame / totalFrames) * 100),
            elapsedSec: (performance.now() - startTime) / 1000,
            estimatedRemainingSec: 0,
            outputBlob: null,
            outputFileName,
            outputFileSizeBytes: 0,
          };
          onProgress(cancelledState);
          return cancelledState;
        }

        const progress = computeFrameProgress(
          frame,
          totalFrames,
          config.startProgress,
          config.endProgress,
        );
        const time = frame / config.fps;

        renderAlphaFrame(progress, time);

        const current = frame + 1;
        const percent = Math.round((current / totalFrames) * 92);
        const elapsed = (performance.now() - startTime) / 1000;
        const avgSecPerFrame = elapsed / current;
        const remainingSec = avgSecPerFrame * (totalFrames - current);

        onProgress({
          phase: 'rendering',
          currentFrame: current,
          totalFrames,
          percent,
          elapsedSec: elapsed,
          estimatedRemainingSec: remainingSec,
          outputBlob: null,
          outputFileName,
          outputFileSizeBytes: 0,
        });

        await new Promise((resolve) =>
          setTimeout(resolve, Math.max(16, frameIntervalMs)),
        );
      }

      onProgress({
        phase: 'encoding',
        currentFrame: totalFrames,
        totalFrames,
        percent: 95,
        elapsedSec: (performance.now() - startTime) / 1000,
        estimatedRemainingSec: 1,
        outputBlob: null,
        outputFileName,
        outputFileSizeBytes: 0,
      });

      if (recorder.state !== 'inactive') {
        recorder.stop();
        await stopPromise;
      }

      const webmBlob = new Blob(chunks, { type: cap.mimeType });
      const completedState: MagicExportProgressState = {
        phase: 'completed',
        currentFrame: totalFrames,
        totalFrames,
        percent: 100,
        elapsedSec: (performance.now() - startTime) / 1000,
        estimatedRemainingSec: 0,
        outputBlob: webmBlob,
        outputFileName,
        outputFileSizeBytes: webmBlob.size,
      };
      onProgress(completedState);
      return completedState;
    } finally {
      stream.getTracks().forEach((t) => t.stop());
    }
  }
}
