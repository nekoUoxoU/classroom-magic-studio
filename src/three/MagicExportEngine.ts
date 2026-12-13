import * as THREE from 'three';
import JSZip from 'jszip';
import { directionToShaderCode } from '../studio/magicBurn';
import {
  computeCameraFrustum,
  computeExportDimensions,
  computeExportTotalFrames,
  computeFrameProgress,
  generateExportFileName,
} from '../studio/magicExport';
import type {
  MagicExportConfig,
  MagicExportProgressState,
} from '../studio/magicExportTypes';
import type { MagicSettings } from '../studio/types';
import {
  attachMagicBurnShader,
  createMagicBurnShaderUniforms,
} from './RitualPaperRig';

export interface MagicExportMaps {
  circleMap: THREE.Texture | null;
  emissiveMaskMap: THREE.Texture | null;
  normalMap?: THREE.Texture | null;
}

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

    // 1. Offscreen Canvas & WebGLRenderer with transparency
    const canvas = document.createElement('canvas');
    canvas.width = dimensions.width;
    canvas.height = dimensions.height;

    const renderer = new THREE.WebGLRenderer({
      canvas,
      alpha: true,
      antialias: true,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.setPixelRatio(1);
    renderer.setSize(dimensions.width, dimensions.height);
    renderer.setClearColor(0x000000, 0); // 100% transparent clear color

    // 2. Offscreen Scene
    const scene = new THREE.Scene();
    scene.background = null;

    // Neutral balanced studio lights to illuminate rune ink & paper relief without room shadows
    const ambientLight = new THREE.AmbientLight(0xffffff, 2.2);
    const dirLight = new THREE.DirectionalLight(0xffffff, 1.4);
    dirLight.position.set(0, 0, 5);
    scene.add(ambientLight);
    scene.add(dirLight);

    // 3. Orthographic Camera with Margin Framing
    const frustum = computeCameraFrustum(
      dimensions.width,
      dimensions.height,
      config.marginPercent,
    );
    // Scale frustum to match the 14:9 magic circle plane height of 0.288 in world units
    const planeH = 0.288;
    const planeW = 0.448; // 0.288 * (14/9)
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

    // 4. Magic Circle Mesh & Isolated Material with exact same GLSL burn shader
    const uniforms = createMagicBurnShaderUniforms();
    const material = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: magicSettings.circleOpacity,
      roughness: 0.88,
      metalness: 0.03,
      emissive: new THREE.Color(magicSettings.glowColor),
      emissiveIntensity: magicSettings.glowIntensity * 0.14,
      depthWrite: false,
    });

    material.map = maps.circleMap;
    material.emissiveMap = maps.emissiveMaskMap;
    if (maps.normalMap) {
      material.normalMap = maps.normalMap;
      material.normalScale.set(0.4, 0.4);
    }

    attachMagicBurnShader(material, uniforms, `magic-export-${Date.now()}`);

    const geometry = new THREE.PlaneGeometry(planeW, planeH);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(0, 0, 0);
    scene.add(mesh);

    // Initial progress notification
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
          renderer,
          scene,
          camera,
          uniforms,
          canvas,
          config,
          magicSettings,
          totalFrames,
          outputFileName,
          startTime,
          onProgress,
        );
      }
      return await this.exportPngZip(
        renderer,
        scene,
        camera,
        uniforms,
        canvas,
        config,
        magicSettings,
        totalFrames,
        outputFileName,
        startTime,
        onProgress,
      );
    } finally {
      // Clean up WebGL resources
      geometry.dispose();
      material.dispose();
      renderer.dispose();
    }
  }

  private async exportPngZip(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.Camera,
    uniforms: ReturnType<typeof createMagicBurnShaderUniforms>,
    canvas: HTMLCanvasElement,
    config: MagicExportConfig,
    magicSettings: MagicSettings,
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

      // Update shader uniforms deterministically for this exact frame
      uniforms.uBurnProgress.value = progress;
      uniforms.uBurnAction.value = config.action === 'disappear' ? 1.0 : 0.0;
      uniforms.uBurnDir.value = directionToShaderCode(magicSettings.burnDirection);
      uniforms.uBurnEdgeWidth.value = magicSettings.burnEdgeWidth;
      uniforms.uBurnIrregularity.value = magicSettings.burnIrregularity;
      uniforms.uBurnTime.value = time;
      uniforms.uBurnGlowEnabled.value = magicSettings.burnGlowEnabled ? 1.0 : 0.0;
      uniforms.uCircleGlowEnabled.value = magicSettings.circleGlowEnabled ? 1.0 : 0.0;

      renderer.render(scene, camera);

      // Extract high-quality transparent PNG blob
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((b) => resolve(b), 'image/png'),
      );

      if (blob) {
        const frameIndexStr = String(frame + 1).padStart(4, '0');
        zip.file(`frame_${frameIndexStr}.png`, blob);
      }

      const current = frame + 1;
      const percent = Math.round((current / totalFrames) * 85); // 0..85% for rendering, 85..100% for zipping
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

      // Yield briefly to main thread every frame so UI stays responsive and cancel works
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

    // Phase: Zipping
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
      (meta) => {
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
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.Camera,
    uniforms: ReturnType<typeof createMagicBurnShaderUniforms>,
    canvas: HTMLCanvasElement,
    config: MagicExportConfig,
    magicSettings: MagicSettings,
    totalFrames: number,
    outputFileName: string,
    startTime: number,
    onProgress: (state: MagicExportProgressState) => void,
  ): Promise<MagicExportProgressState> {
    if (typeof MediaRecorder === 'undefined' || !canvas.captureStream) {
      throw new Error('お使いのブラウザはMediaRecorder APIに対応していません。PNG連番をご利用ください。');
    }

    const mimeTypes = [
      'video/webm;codecs=vp9',
      'video/webm;codecs=vp8',
      'video/webm',
    ];
    const mimeType = mimeTypes.find((m) => MediaRecorder.isTypeSupported(m)) ?? 'video/webm';

    const stream = canvas.captureStream(config.fps);
    const chunks: Blob[] = [];
    const recorder = new MediaRecorder(stream, {
      mimeType,
      videoBitsPerSecond: 16000000,
    });

    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) {
        chunks.push(e.data);
      }
    };

    recorder.start();

    const frameIntervalMs = 1000 / config.fps;

    for (let frame = 0; frame < totalFrames; frame++) {
      if (this.isCancelled) {
        recorder.stop();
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

      uniforms.uBurnProgress.value = progress;
      uniforms.uBurnAction.value = config.action === 'disappear' ? 1.0 : 0.0;
      uniforms.uBurnDir.value = directionToShaderCode(magicSettings.burnDirection);
      uniforms.uBurnEdgeWidth.value = magicSettings.burnEdgeWidth;
      uniforms.uBurnIrregularity.value = magicSettings.burnIrregularity;
      uniforms.uBurnTime.value = time;
      uniforms.uBurnGlowEnabled.value = magicSettings.burnGlowEnabled ? 1.0 : 0.0;
      uniforms.uCircleGlowEnabled.value = magicSettings.circleGlowEnabled ? 1.0 : 0.0;

      renderer.render(scene, camera);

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

      // Wait frame duration for accurate video playback timing
      await new Promise((resolve) => setTimeout(resolve, Math.max(16, frameIntervalMs)));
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

    const webmBlob = await new Promise<Blob>((resolve) => {
      recorder.onstop = () => {
        resolve(new Blob(chunks, { type: mimeType }));
      };
      recorder.stop();
    });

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
  }
}
