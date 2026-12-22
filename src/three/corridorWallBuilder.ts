import * as THREE from 'three';
import { CLASSROOM_DIMENSIONS } from '../studio/presets';
import { CORRIDOR_WALL_RECTS } from '../studio/schoolProps';
import { buildFramedBoardGroup, createClothBoardTextures } from './schoolPropBuilder';
import type { TextureBundle } from './textures';

export interface CorridorWallRig {
  root: THREE.Group;
  /** Plain side chalkboard, front of the middle pillar. */
  chalkboardGroup: THREE.Group;
  /** Green felt bulletin board, behind the middle pillar (posters go on it later). */
  bulletinBoardGroup: THREE.Group;
}

/** Felt colour of the corridor bulletin board: a clearer green than the front cloth board. */
const CORRIDOR_BOARD_GREEN = '#4a7656';

/**
 * Boards on the corridor wall (x = +4.9). Each board group is built in wall-local coordinates
 * (x along the wall, y up, +z into the room) and turned to face the room (-X).
 */
export function buildCorridorWallBoards(
  textures: TextureBundle,
  maxAnisotropy: number,
  track: <T extends { dispose: () => void }>(res: T) => T,
  mats: {
    trimWoodMat: THREE.MeshStandardMaterial;
    aluminumFrameMat: THREE.MeshStandardMaterial;
    darkMetalMat: THREE.MeshStandardMaterial;
  },
): CorridorWallRig {
  const { trimWoodMat, aluminumFrameMat, darkMetalMat } = mats;
  const wallX = CLASSROOM_DIMENSIONS.corridorWallX;

  const root = new THREE.Group();
  root.name = 'CorridorWallBoardsRoot';
  // Local +Z (out of the board) -> world -X (into the room); local +X -> world +Z (to the back).
  root.position.set(wallX, 0, 0);
  root.rotation.y = -Math.PI / 2;

  // -------------------------------------------------------------------------
  // Side chalkboard (always plain: independent of the front board's notes switch)
  // -------------------------------------------------------------------------
  const cbRect = CORRIDOR_WALL_RECTS.chalkboard;
  const chalkboardGroup = new THREE.Group();
  chalkboardGroup.name = 'CorridorChalkboard';
  chalkboardGroup.position.set(cbRect.x, cbRect.y, 0);

  const frameT = 0.045;
  const frameD = 0.05;
  const faceW = cbRect.width - frameT * 2 + 0.01;
  const faceH = cbRect.height - frameT * 2 + 0.01;

  // Backing panel flush on the wall so the board never floats.
  const backing = new THREE.Mesh(
    track(new THREE.BoxGeometry(cbRect.width - 0.01, cbRect.height - 0.01, 0.012)),
    trimWoodMat,
  );
  backing.position.z = 0.006;
  backing.receiveShadow = true;
  chalkboardGroup.add(backing);

  const slateMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.chalkboardCleanMap,
      roughnessMap: textures.chalkboardRoughnessMap,
      roughness: 0.82,
      metalness: 0.02,
    }),
  );
  const slate = new THREE.Mesh(track(new THREE.BoxGeometry(faceW, faceH, 0.016)), slateMat);
  slate.position.z = 0.02;
  slate.receiveShadow = true;
  chalkboardGroup.add(slate);

  const hFrame = track(new THREE.BoxGeometry(cbRect.width, frameT, frameD));
  const vFrame = track(new THREE.BoxGeometry(frameT, cbRect.height - frameT * 2, frameD));
  const rails: Array<[THREE.BufferGeometry, number, number]> = [
    [hFrame, 0, cbRect.height / 2 - frameT / 2],
    [hFrame, 0, -cbRect.height / 2 + frameT / 2],
    [vFrame, -cbRect.width / 2 + frameT / 2, 0],
    [vFrame, cbRect.width / 2 - frameT / 2, 0],
  ];
  for (const [geo, x, y] of rails) {
    const rail = new THREE.Mesh(geo, trimWoodMat);
    rail.position.set(x, y, frameD / 2);
    rail.castShadow = true;
    rail.receiveShadow = true;
    chalkboardGroup.add(rail);
  }

  // Chalk tray in front of the bottom rail, resting on the wainscot cap, with an eraser and chalk.
  const trayY = -cbRect.height / 2 + 0.016;
  const tray = new THREE.Mesh(
    track(new THREE.BoxGeometry(cbRect.width - 0.04, 0.032, 0.11)),
    aluminumFrameMat,
  );
  tray.position.set(0, trayY, 0.055);
  tray.castShadow = true;
  tray.receiveShadow = true;
  chalkboardGroup.add(tray);

  const eraser = new THREE.Mesh(track(new THREE.BoxGeometry(0.14, 0.035, 0.055)), darkMetalMat);
  eraser.position.set(0.9, trayY + 0.034, 0.07);
  eraser.castShadow = true;
  chalkboardGroup.add(eraser);

  const chalkMat = track(new THREE.MeshStandardMaterial({ color: 0xf4f4f0, roughness: 0.9 }));
  const chalkGeo = track(new THREE.CylinderGeometry(0.006, 0.006, 0.065, 8));
  for (const [cx, rot] of [
    [-0.62, 0.2],
    [-0.55, -0.12],
  ] as const) {
    const stick = new THREE.Mesh(chalkGeo, chalkMat);
    stick.rotation.z = Math.PI / 2 + rot;
    stick.position.set(cx, trayY + 0.022, 0.075);
    chalkboardGroup.add(stick);
  }
  root.add(chalkboardGroup);

  // -------------------------------------------------------------------------
  // Green felt bulletin board (same build as the front boards)
  // -------------------------------------------------------------------------
  const bbRect = CORRIDOR_WALL_RECTS.bulletinBoard;
  // Keep the felt weave the same size as on the 1.34 x 0.98 front board.
  const felt = createClothBoardTextures(
    maxAnisotropy,
    CORRIDOR_BOARD_GREEN,
    3 * (bbRect.width / 1.34),
    2.2 * (bbRect.height / 0.98),
  );
  track(felt.map);
  track(felt.normalMap);
  const feltMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: felt.map,
      normalMap: felt.normalMap,
      normalScale: new THREE.Vector2(0.6, 0.6),
      roughness: 0.94,
      metalness: 0.0,
    }),
  );
  const bulletinBoardGroup = buildFramedBoardGroup(
    track,
    bbRect.width,
    bbRect.height,
    feltMat,
    trimWoodMat,
    aluminumFrameMat,
    'CorridorGreenBulletinBoard',
  );
  bulletinBoardGroup.position.set(bbRect.x, bbRect.y, 0);
  root.add(bulletinBoardGroup);

  return { root, chalkboardGroup, bulletinBoardGroup };
}
