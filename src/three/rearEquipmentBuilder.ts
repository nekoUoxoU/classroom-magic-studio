import * as THREE from 'three';
import {
  OPEN_SHELF_COLS,
  OPEN_SHELF_COMPARTMENTS,
  OPEN_SHELF_ROWS,
  REAR_BULLETIN_NOTICES_SPEC,
  REAR_EQUIPMENT_RECTS,
  type BulletinNoticeSpec,
} from '../studio/schoolProps';
import {
  configurePropTexture,
  createCorkBoardTextures,
  createNoticeCanvasTexture,
} from './schoolPropBuilder';

export interface RearEquipmentRig {
  root: THREE.Group;
  rearBulletinBoardGroup: THREE.Group;
  cleaningLockerGroup: THREE.Group;
  openStorageShelfGroup: THREE.Group;
}

function createCleaningPlaqueTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const w = 256;
  const h = 96;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = '#f2efe7';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#3b4550';
  ctx.lineWidth = 4;
  ctx.strokeRect(4, 4, w - 8, h - 8);

  ctx.fillStyle = '#222a33';
  ctx.font = 'bold 30px "Noto Sans JP", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('清掃用具入', w / 2, h / 2 + 2);

  return configurePropTexture(c, true, maxAnisotropy);
}

/**
 * Builds the 3 toggleable rear-classroom large fixtures along the back wall (z = +backWallZ):
 *  1. rearBulletinBoardGroup: Wooden-framed cork bulletin board w/ varied layered notices
 *  2. cleaningLockerGroup: Tall Japanese school cleaning supply locker w/ broom, mop, dustpan, bucket
 *  3. openStorageShelfGroup: Compartmentalized wooden open storage shelf w/ binders, textbooks, boxes & empty slots
 */
export function buildRearClassroomEquipment(
  maxAnisotropy: number,
  track: <T extends { dispose: () => void }>(res: T) => T,
  mats: {
    wainscotWoodMat: THREE.MeshStandardMaterial;
    trimWoodMat: THREE.MeshStandardMaterial;
    deskWoodMat: THREE.MeshStandardMaterial;
    aluminumFrameMat: THREE.MeshStandardMaterial;
    darkMetalMat: THREE.MeshStandardMaterial;
  },
  backWallZ: number,
): RearEquipmentRig {
  const root = new THREE.Group();
  root.name = 'RearClassroomEquipmentRoot';

  const {
    wainscotWoodMat,
    trimWoodMat,
    deskWoodMat,
    aluminumFrameMat,
    darkMetalMat,
  } = mats;

  // =========================================================================
  // 1. REAR CORK BULLETIN BOARD + VARIED SCHOOL NOTICES
  // =========================================================================
  const rearBulletinBoardGroup = new THREE.Group();
  rearBulletinBoardGroup.name = 'RearBulletinBoardGroup';
  const boardSpec = REAR_EQUIPMENT_RECTS.rearBulletinBoard;
  // Mounted flush on back wall, rotated PI so local +Z faces -Z (into the classroom)
  rearBulletinBoardGroup.position.set(boardSpec.x, boardSpec.y, backWallZ);
  rearBulletinBoardGroup.rotation.y = Math.PI;

  const corkTex = createCorkBoardTextures(maxAnisotropy);
  track(corkTex.map);
  track(corkTex.normalMap);
  const corkMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: corkTex.map,
      normalMap: corkTex.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughness: 0.92,
      metalness: 0.0,
    }),
  );

  const bw = boardSpec.width;
  const bh = boardSpec.height;
  const boardBack = new THREE.Mesh(
    track(new THREE.BoxGeometry(bw - 0.03, bh - 0.03, 0.022)),
    corkMat,
  );
  boardBack.position.z = 0.011;
  boardBack.castShadow = true;
  boardBack.receiveShadow = true;
  rearBulletinBoardGroup.add(boardBack);

  const frameThick = 0.038;
  const frameDepth = 0.038;
  const hRailGeo = track(new THREE.BoxGeometry(bw, frameThick, frameDepth));
  const vRailGeo = track(
    new THREE.BoxGeometry(frameThick, bh - frameThick * 2, frameDepth),
  );

  const topRail = new THREE.Mesh(hRailGeo, trimWoodMat);
  topRail.position.set(0, bh / 2 - frameThick / 2, frameDepth / 2);
  topRail.castShadow = true;
  topRail.receiveShadow = true;
  rearBulletinBoardGroup.add(topRail);

  const botRail = new THREE.Mesh(hRailGeo, trimWoodMat);
  botRail.position.set(0, -bh / 2 + frameThick / 2, frameDepth / 2);
  botRail.castShadow = true;
  botRail.receiveShadow = true;
  rearBulletinBoardGroup.add(botRail);

  const leftRail = new THREE.Mesh(vRailGeo, trimWoodMat);
  leftRail.position.set(-bw / 2 + frameThick / 2, 0, frameDepth / 2);
  leftRail.castShadow = true;
  leftRail.receiveShadow = true;
  rearBulletinBoardGroup.add(leftRail);

  const rightRail = new THREE.Mesh(vRailGeo, trimWoodMat);
  rightRail.position.set(bw / 2 - frameThick / 2, 0, frameDepth / 2);
  rightRail.castShadow = true;
  rightRail.receiveShadow = true;
  rearBulletinBoardGroup.add(rightRail);

  // Subtle top hanging brackets
  const bracketGeo = track(new THREE.BoxGeometry(0.032, 0.026, 0.012));
  for (const bx of [-bw * 0.38, 0, bw * 0.38]) {
    const br = new THREE.Mesh(bracketGeo, aluminumFrameMat);
    br.position.set(bx, bh / 2 + 0.008, 0.009);
    rearBulletinBoardGroup.add(br);
  }

  // Pushpins & notice sheets
  const pinMats: Record<BulletinNoticeSpec['pinStyle'], THREE.MeshStandardMaterial> = {
    pushpinRed: track(new THREE.MeshStandardMaterial({ color: 0xc93b32, roughness: 0.35 })),
    pushpinBlue: track(new THREE.MeshStandardMaterial({ color: 0x2f6cb5, roughness: 0.35 })),
    pushpinYellow: track(new THREE.MeshStandardMaterial({ color: 0xdca530, roughness: 0.38 })),
    pushpinGreen: track(new THREE.MeshStandardMaterial({ color: 0x358756, roughness: 0.35 })),
    magnet: track(
      new THREE.MeshStandardMaterial({ color: 0x3564a6, roughness: 0.32, metalness: 0.15 }),
    ),
  };
  const pinHeadGeo = track(new THREE.CylinderGeometry(0.0055, 0.0045, 0.009, 10));
  const pinStemGeo = track(new THREE.CylinderGeometry(0.0022, 0.0022, 0.006, 8));

  const addPin = (
    parent: THREE.Group,
    px: number,
    py: number,
    pz: number,
    style: BulletinNoticeSpec['pinStyle'],
  ) => {
    const pGroup = new THREE.Group();
    pGroup.position.set(px, py, pz);
    const stem = new THREE.Mesh(pinStemGeo, aluminumFrameMat);
    stem.rotation.x = Math.PI / 2;
    stem.position.z = 0.003;
    pGroup.add(stem);

    const head = new THREE.Mesh(pinHeadGeo, pinMats[style]);
    head.rotation.x = Math.PI / 2;
    head.position.z = 0.008;
    head.castShadow = true;
    pGroup.add(head);
    parent.add(pGroup);
  };

  const boardSurfaceZ = 0.022;
  REAR_BULLETIN_NOTICES_SPEC.forEach((spec, idx) => {
    const sheetGroup = new THREE.Group();
    sheetGroup.name = `RearNotice_${spec.id}`;
    sheetGroup.position.set(spec.offsetX, spec.offsetY, boardSurfaceZ + spec.layerOffsetZ);
    sheetGroup.rotation.z = spec.rotationZ;

    const paperGeo = track(new THREE.PlaneGeometry(spec.width, spec.height, 4, 4));
    const posAttr = paperGeo.attributes.position as THREE.BufferAttribute;
    for (let vi = 0; vi < posAttr.count; vi++) {
      const vx = posAttr.getX(vi);
      const vy = posAttr.getY(vi);
      const u = vx / spec.width + 0.5;
      const vDown = Math.max(0, 0.5 - vy / spec.height);
      const cornerLift =
        Math.pow(vDown, 1.8) * (0.0012 + 0.0028 * Math.abs(u - 0.5) * 2);
      posAttr.setZ(vi, cornerLift + 0.0012);
    }
    paperGeo.computeVertexNormals();

    const paperTex = track(
      createNoticeCanvasTexture(spec.kind, spec.paperTint, maxAnisotropy, 50 + idx),
    );
    const paperMesh = new THREE.Mesh(
      paperGeo,
      track(
        new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map: paperTex,
          roughness: 0.88,
          metalness: 0.0,
          side: THREE.DoubleSide,
        }),
      ),
    );
    paperMesh.castShadow = true;
    paperMesh.receiveShadow = true;
    sheetGroup.add(paperMesh);

    const backing = new THREE.Mesh(
      track(new THREE.BoxGeometry(spec.width, spec.height, 0.0014)),
      track(new THREE.MeshStandardMaterial({ color: 0xe6dfd0, roughness: 0.92 })),
    );
    backing.position.z = 0.0004;
    backing.castShadow = true;
    sheetGroup.add(backing);

    if (spec.dualPin) {
      addPin(sheetGroup, -spec.width * 0.36, spec.height * 0.42, 0.0016, spec.pinStyle);
      addPin(sheetGroup, spec.width * 0.36, spec.height * 0.42, 0.0016, spec.pinStyle);
    } else {
      addPin(sheetGroup, 0, spec.height * 0.42, 0.0016, spec.pinStyle);
    }

    rearBulletinBoardGroup.add(sheetGroup);
  });

  root.add(rearBulletinBoardGroup);

  // =========================================================================
  // 2. JAPANESE SCHOOL CLEANING SUPPLY LOCKER (掃除用具入れ)
  // =========================================================================
  const cleaningLockerGroup = new THREE.Group();
  cleaningLockerGroup.name = 'CleaningSupplyLockerGroup';
  const clSpec = REAR_EQUIPMENT_RECTS.cleaningLocker;
  cleaningLockerGroup.position.set(clSpec.x, 0, backWallZ);
  cleaningLockerGroup.rotation.y = Math.PI;

  const clW = clSpec.width; // 0.60
  const clH = clSpec.height; // 1.84
  const clD = clSpec.depth; // 0.42
  const panelT = 0.022;

  // Light warm plywood interior so cleaning tools read clearly inside the cabinet
  const interiorWoodMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xb89b74,
      roughness: 0.84,
      metalness: 0.02,
    }),
  );

  // Back panel
  const clBack = new THREE.Mesh(
    track(new THREE.BoxGeometry(clW, clH - 0.02, 0.018)),
    interiorWoodMat,
  );
  clBack.position.set(0, (clH - 0.02) / 2, 0.009);
  clBack.castShadow = true;
  clBack.receiveShadow = true;
  cleaningLockerGroup.add(clBack);

  // Left & Right side walls
  const sideGeo = track(new THREE.BoxGeometry(panelT, clH - 0.02, clD - 0.02));
  for (const sx of [-clW / 2 + panelT / 2, clW / 2 - panelT / 2]) {
    const side = new THREE.Mesh(sideGeo, wainscotWoodMat);
    side.position.set(sx, (clH - 0.02) / 2, (clD - 0.02) / 2);
    side.castShadow = true;
    side.receiveShadow = true;
    cleaningLockerGroup.add(side);
  }

  // Plinth kickboard + bottom deck
  const plinth = new THREE.Mesh(
    track(new THREE.BoxGeometry(clW - panelT * 2, 0.075, clD - 0.05)),
    trimWoodMat,
  );
  plinth.position.set(0, 0.0375, (clD - 0.05) / 2);
  plinth.castShadow = true;
  plinth.receiveShadow = true;
  cleaningLockerGroup.add(plinth);

  // Galvanized steel drip pan on locker floor
  const dripPanMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x8f979e,
      roughness: 0.42,
      metalness: 0.68,
    }),
  );
  const dripPan = new THREE.Mesh(
    track(new THREE.BoxGeometry(clW - panelT * 2 - 0.015, 0.016, clD - 0.06)),
    dripPanMat,
  );
  dripPan.position.set(0, 0.083, (clD - 0.04) / 2);
  dripPan.receiveShadow = true;
  cleaningLockerGroup.add(dripPan);

  // Top board + overhanging trim cornice
  const clTop = new THREE.Mesh(
    track(new THREE.BoxGeometry(clW + 0.02, 0.032, clD + 0.01)),
    trimWoodMat,
  );
  clTop.position.set(0, clH - 0.016, (clD + 0.01) / 2);
  clTop.castShadow = true;
  clTop.receiveShadow = true;
  cleaningLockerGroup.add(clTop);

  // Upper internal storage shelf (y = 1.46)
  const upperShelf = new THREE.Mesh(
    track(new THREE.BoxGeometry(clW - panelT * 2, 0.02, clD - 0.08)),
    interiorWoodMat,
  );
  upperShelf.position.set(0, 1.46, (clD - 0.08) / 2 + 0.018);
  upperShelf.castShadow = true;
  upperShelf.receiveShadow = true;
  cleaningLockerGroup.add(upperShelf);

  // Folded cleaning cloths (雑巾) & spray/detergent bottle on upper shelf
  const ragWhiteMat = track(new THREE.MeshStandardMaterial({ color: 0xeae6dc, roughness: 0.94 }));
  const ragStitchMat = track(new THREE.MeshStandardMaterial({ color: 0x3b6696, roughness: 0.85 }));
  for (let r = 0; r < 2; r++) {
    const rag = new THREE.Mesh(track(new THREE.BoxGeometry(0.16, 0.022, 0.12)), ragWhiteMat);
    rag.position.set(0.11, 1.481 + r * 0.024, 0.18);
    rag.rotation.y = r * 0.08;
    rag.castShadow = true;
    cleaningLockerGroup.add(rag);
    const stitch = new THREE.Mesh(track(new THREE.BoxGeometry(0.162, 0.005, 0.014)), ragStitchMat);
    stitch.position.set(0.11, 1.481 + r * 0.024, 0.22);
    cleaningLockerGroup.add(stitch);
  }
  const bottleMat = track(new THREE.MeshStandardMaterial({ color: 0x458068, roughness: 0.45 }));
  const bottle = new THREE.Mesh(track(new THREE.CylinderGeometry(0.036, 0.04, 0.14, 14)), bottleMat);
  bottle.position.set(-0.14, 1.54, 0.17);
  bottle.castShadow = true;
  cleaningLockerGroup.add(bottle);
  const bottleCap = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.016, 0.02, 0.04, 10)),
    ragWhiteMat,
  );
  bottleCap.position.set(-0.14, 1.63, 0.17);
  cleaningLockerGroup.add(bottleCap);

  // Internal hanging hook bar (y = 1.32) + metal S-hooks
  const hookBar = new THREE.Mesh(
    track(new THREE.BoxGeometry(clW - panelT * 2 - 0.04, 0.018, 0.025)),
    trimWoodMat,
  );
  hookBar.position.set(0, 1.32, 0.032);
  cleaningLockerGroup.add(hookBar);

  const hookGeo = track(new THREE.CylinderGeometry(0.004, 0.004, 0.045, 8));
  for (const hx of [-0.16, 0.0, 0.16]) {
    const hook = new THREE.Mesh(hookGeo, aluminumFrameMat);
    hook.rotation.x = Math.PI / 3;
    hook.position.set(hx, 1.315, 0.055);
    cleaningLockerGroup.add(hook);
  }

  // --- CLEANING TOOLS INSIDE LOCKER ---
  // 1. Broom (ほうき) leaning on aisle-side inside locker
  const broomGroup = new THREE.Group();
  broomGroup.position.set(0.14, 0.095, 0.14);
  broomGroup.rotation.z = 0.045;
  broomGroup.rotation.x = 0.04;

  const bambooMat = track(new THREE.MeshStandardMaterial({ color: 0xc29e65, roughness: 0.68 }));
  const broomHandle = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.011, 0.012, 1.12, 10)),
    bambooMat,
  );
  broomHandle.position.y = 0.72;
  broomHandle.castShadow = true;
  broomGroup.add(broomHandle);

  const broomCollar = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.022, 0.026, 0.05, 10)),
    darkMetalMat,
  );
  broomCollar.position.y = 0.17;
  broomGroup.add(broomCollar);

  const strawMat = track(new THREE.MeshStandardMaterial({ color: 0xcfa866, roughness: 0.9 }));
  const broomBristles = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.19, 0.17, 0.036)),
    strawMat,
  );
  broomBristles.position.y = 0.085;
  broomBristles.castShadow = true;
  broomGroup.add(broomBristles);
  cleaningLockerGroup.add(broomGroup);

  // 2. Deck / Floor Mop (モップ) in middle
  const mopGroup = new THREE.Group();
  mopGroup.position.set(0.02, 0.095, 0.21);
  mopGroup.rotation.z = -0.035;
  mopGroup.rotation.x = -0.03;

  const mopHandle = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.012, 0.012, 1.24, 10)),
    aluminumFrameMat,
  );
  mopHandle.position.y = 0.74;
  mopHandle.castShadow = true;
  mopGroup.add(mopHandle);

  const mopClamp = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.16, 0.028, 0.032)),
    darkMetalMat,
  );
  mopClamp.position.y = 0.13;
  mopGroup.add(mopClamp);

  const mopYarnMat = track(new THREE.MeshStandardMaterial({ color: 0xeeeae0, roughness: 0.94 }));
  const mopHead = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.18, 0.125, 0.065)),
    mopYarnMat,
  );
  mopHead.position.y = 0.065;
  mopHead.castShadow = true;
  mopGroup.add(mopHead);
  cleaningLockerGroup.add(mopGroup);

  // 3. Dustpan (ちりとり) leaning on corridor-side back
  const dustpanGroup = new THREE.Group();
  dustpanGroup.position.set(-0.14, 0.095, 0.12);
  dustpanGroup.rotation.y = 0.25;
  dustpanGroup.rotation.x = 0.08;

  const dustpanMat = track(
    new THREE.MeshStandardMaterial({ color: 0x466d94, roughness: 0.52, metalness: 0.22 }),
  );
  const dustpanBase = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.18, 0.012, 0.15)),
    dustpanMat,
  );
  dustpanBase.position.set(0, 0.01, 0.05);
  dustpanBase.castShadow = true;
  dustpanGroup.add(dustpanBase);

  const dustpanBack = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.18, 0.06, 0.014)),
    dustpanMat,
  );
  dustpanBack.position.set(0, 0.038, -0.02);
  dustpanGroup.add(dustpanBack);

  for (const sx of [-0.085, 0.085]) {
    const side = new THREE.Mesh(track(new THREE.BoxGeometry(0.01, 0.048, 0.14)), dustpanMat);
    side.position.set(sx, 0.03, 0.045);
    dustpanGroup.add(side);
  }
  const dustpanPole = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.008, 0.008, 0.62, 8)),
    aluminumFrameMat,
  );
  dustpanPole.position.set(0, 0.34, -0.02);
  dustpanPole.castShadow = true;
  dustpanGroup.add(dustpanPole);
  cleaningLockerGroup.add(dustpanGroup);

  // 4. School Bucket (バケツ) resting on drip pan in front-right
  const bucketGroup = new THREE.Group();
  bucketGroup.position.set(-0.11, 0.092, 0.27);
  const bucketPts: THREE.Vector2[] = [
    new THREE.Vector2(0, 0),
    new THREE.Vector2(0.088, 0),
    new THREE.Vector2(0.112, 0.21),
    new THREE.Vector2(0.118, 0.222),
    new THREE.Vector2(0.106, 0.222),
    new THREE.Vector2(0.082, 0.012),
    new THREE.Vector2(0, 0.012),
  ];
  const bucketMat = track(
    new THREE.MeshStandardMaterial({ color: 0x447eb8, roughness: 0.42, metalness: 0.08 }),
  );
  const bucketBody = new THREE.Mesh(
    track(new THREE.LatheGeometry(bucketPts, 20)),
    bucketMat,
  );
  bucketBody.castShadow = true;
  bucketBody.receiveShadow = true;
  bucketGroup.add(bucketBody);

  const bailRing = new THREE.Mesh(
    track(new THREE.TorusGeometry(0.112, 0.004, 6, 18, Math.PI)),
    aluminumFrameMat,
  );
  bailRing.position.y = 0.205;
  bailRing.rotation.x = 0.9;
  bucketGroup.add(bailRing);
  cleaningLockerGroup.add(bucketGroup);

  // --- DOUBLE DOORS WITH LOUVERS, HANDLES, HINGES & PLAQUE ---
  const doorH = clH - 0.115; // 1.725
  const doorW = (clW - 0.014) / 2; // 0.293
  const doorZ = clD - 0.01;
  const doorY = 0.075 + doorH / 2;

  const buildLockerDoor = (hingeOnRightSide: boolean, isOpenSide: boolean): THREE.Group => {
    const pivot = new THREE.Group();
    const hingeX = hingeOnRightSide ? clW / 2 - 0.008 : -clW / 2 + 0.008;
    const dir = hingeOnRightSide ? -1 : 1; // +1 extends +X from left hinge; -1 extends -X from right hinge
    pivot.position.set(hingeX, doorY, doorZ);

    const doorFrame = new THREE.Group();
    // Recessed main door leaf
    const leaf = new THREE.Mesh(
      track(new THREE.BoxGeometry(doorW - 0.004, doorH, 0.016)),
      wainscotWoodMat,
    );
    leaf.position.set(dir * (doorW / 2), 0, 0);
    leaf.castShadow = true;
    leaf.receiveShadow = true;
    doorFrame.add(leaf);

    // Door perimeter stile trim
    const vStileGeo = track(new THREE.BoxGeometry(0.032, doorH, 0.022));
    const hRailDoorGeo = track(new THREE.BoxGeometry(doorW - 0.064, 0.042, 0.022));
    for (const sx of [0.016, doorW - 0.016]) {
      const stile = new THREE.Mesh(vStileGeo, trimWoodMat);
      stile.position.set(dir * sx, 0, 0.002);
      doorFrame.add(stile);
    }
    for (const ry of [doorH / 2 - 0.021, -doorH / 2 + 0.021]) {
      const rail = new THREE.Mesh(hRailDoorGeo, trimWoodMat);
      rail.position.set(dir * (doorW / 2), ry, 0.002);
      doorFrame.add(rail);
    }

    // Upper & lower louver vent slats (authentic school cleaning locker detail)
    const louverGeo = track(new THREE.BoxGeometry(doorW - 0.085, 0.012, 0.01));
    for (const baseY of [0.58, -0.58]) {
      for (let li = 0; li < 4; li++) {
        const slat = new THREE.Mesh(louverGeo, darkMetalMat);
        slat.position.set(dir * (doorW / 2), baseY + (li - 1.5) * 0.026, 0.01);
        slat.rotation.x = 0.35;
        doorFrame.add(slat);
      }
    }

    // Hinges (3 metal knuckles)
    const hingeGeo = track(new THREE.CylinderGeometry(0.006, 0.006, 0.042, 8));
    for (const hy of [-0.62, 0.0, 0.62]) {
      const hinge = new THREE.Mesh(hingeGeo, aluminumFrameMat);
      hinge.position.set(dir * 0.004, hy, 0.013);
      doorFrame.add(hinge);
    }

    // Metal D-handle near meeting stile
    const handleX = dir * (doorW - 0.036);
    const handlePlate = new THREE.Mesh(
      track(new THREE.BoxGeometry(0.022, 0.11, 0.006)),
      aluminumFrameMat,
    );
    handlePlate.position.set(handleX, 0.04, 0.013);
    doorFrame.add(handlePlate);

    const handleGrip = new THREE.Mesh(
      track(new THREE.BoxGeometry(0.01, 0.072, 0.022)),
      darkMetalMat,
    );
    handleGrip.position.set(handleX, 0.04, 0.026);
    handleGrip.castShadow = true;
    doorFrame.add(handleGrip);

    // Label plaque on closed/aisle-side door
    if (!isOpenSide) {
      const plaqueTex = track(createCleaningPlaqueTexture(maxAnisotropy));
      const plaque = new THREE.Mesh(
        track(new THREE.BoxGeometry(0.145, 0.054, 0.006)),
        track(
          new THREE.MeshStandardMaterial({
            color: 0xffffff,
            map: plaqueTex,
            roughness: 0.6,
          }),
        ),
      );
      plaque.position.set(dir * (doorW / 2), 0.34, 0.012);
      doorFrame.add(plaque);
    }

    pivot.add(doorFrame);
    return pivot;
  };

  // Aisle-side door (+X locally) stays nearly closed (slightly ajar 0.05 rad) showing plaque & louvers
  const aisleDoor = buildLockerDoor(true, false);
  aisleDoor.rotation.y = 0.05;
  cleaningLockerGroup.add(aisleDoor);

  // Corridor-side door (-X locally) swings wide open (-1.48 rad) so tools inside read clearly from classroom
  const corridorDoor = buildLockerDoor(false, true);
  corridorDoor.rotation.y = -1.48;
  cleaningLockerGroup.add(corridorDoor);

  root.add(cleaningLockerGroup);

  // =========================================================================
  // 3. COMPARTMENTALIZED OPEN WOODEN STORAGE SHELF (オープン収納棚)
  // =========================================================================
  const openStorageShelfGroup = new THREE.Group();
  openStorageShelfGroup.name = 'OpenStorageShelfGroup';
  const shelfSpec = REAR_EQUIPMENT_RECTS.openStorageShelf;
  // Rests cleanly on top of existing rear cubby lockers (y = 1.053)
  openStorageShelfGroup.position.set(shelfSpec.x, 1.053, backWallZ);
  openStorageShelfGroup.rotation.y = Math.PI;

  const shW = shelfSpec.width; // 2.20
  const shH = shelfSpec.height; // 1.16
  const shD = shelfSpec.depth; // 0.36
  const boardT = 0.022;

  // Warm oak back board so open cubbies contrast clearly with stored items & lower wainscot cubbies
  const shBack = new THREE.Mesh(
    track(new THREE.BoxGeometry(shW, shH, 0.016)),
    deskWoodMat,
  );
  shBack.position.set(0, shH / 2, 0.008);
  shBack.castShadow = true;
  shBack.receiveShadow = true;
  openStorageShelfGroup.add(shBack);

  // Outer vertical sides + 4 inner dividers (5 columns)
  const colSpan = (shW - boardT) / OPEN_SHELF_COLS;
  const vDivGeo = track(new THREE.BoxGeometry(boardT, shH - boardT * 2, shD - 0.016));
  for (let c = 0; c <= OPEN_SHELF_COLS; c++) {
    const x = -shW / 2 + boardT / 2 + c * colSpan;
    const div = new THREE.Mesh(vDivGeo, c === 0 || c === OPEN_SHELF_COLS ? trimWoodMat : deskWoodMat);
    div.position.set(x, shH / 2, 0.016 + (shD - 0.016) / 2);
    div.castShadow = true;
    div.receiveShadow = true;
    openStorageShelfGroup.add(div);
  }

  // Top, bottom & 2 inner horizontal shelves (3 rows)
  const rowSpan = (shH - boardT) / OPEN_SHELF_ROWS;
  const hShelfGeo = track(new THREE.BoxGeometry(shW, boardT, shD));
  for (let r = 0; r <= OPEN_SHELF_ROWS; r++) {
    const y = boardT / 2 + r * rowSpan;
    const plank = new THREE.Mesh(
      hShelfGeo,
      r === 0 || r === OPEN_SHELF_ROWS ? trimWoodMat : deskWoodMat,
    );
    plank.position.set(0, y, shD / 2);
    plank.castShadow = true;
    plank.receiveShadow = true;
    openStorageShelfGroup.add(plank);
  }

  // Shared materials for binders, textbooks, archive boxes, rolled charts
  const binderColors = [0x2f4d73, 0x355e4a, 0x7a3934, 0x525a66, 0x9b7740, 0x435b70];
  const binderMats = binderColors.map((col) =>
    track(new THREE.MeshStandardMaterial({ color: col, roughness: 0.72, metalness: 0.05 })),
  );
  const spineLabelMat = track(
    new THREE.MeshStandardMaterial({ color: 0xf4efe3, roughness: 0.85 }),
  );
  const boxBodyMat = track(
    new THREE.MeshStandardMaterial({ color: 0xd9d0be, roughness: 0.88, metalness: 0.02 }),
  );
  const boxLidMat = track(
    new THREE.MeshStandardMaterial({ color: 0x54677a, roughness: 0.74, metalness: 0.05 }),
  );
  const paperRollMat = track(
    new THREE.MeshStandardMaterial({ color: 0xede6d5, roughness: 0.86 }),
  );

  // Populate compartments leaving deliberate empty slots
  OPEN_SHELF_COMPARTMENTS.forEach((slot, sIdx) => {
    if (slot.content === 'empty') return;

    const cubbyCenterX = -shW / 2 + boardT / 2 + (slot.col + 0.5) * colSpan;
    const cubbyFloorY = boardT + slot.row * rowSpan;
    const cubbyGroup = new THREE.Group();
    cubbyGroup.position.set(cubbyCenterX, cubbyFloorY, 0.022);

    if (slot.content === 'binders') {
      const count = 4 + (sIdx % 2);
      for (let i = 0; i < count; i++) {
        const bW = 0.044 + ((i + sIdx) % 2) * 0.008;
        const bH = 0.28 + ((i * 3 + sIdx) % 4) * 0.012;
        const bD = 0.24;
        const mat = binderMats[(i + sIdx) % binderMats.length];
        const bx = -0.14 + i * 0.056;
        const binder = new THREE.Mesh(track(new THREE.BoxGeometry(bW, bH, bD)), mat);
        const tilt = i === count - 1 ? -0.11 : 0;
        binder.position.set(bx + (tilt !== 0 ? 0.02 : 0), bH / 2, bD / 2 + 0.03);
        binder.rotation.z = tilt;
        binder.castShadow = true;
        binder.receiveShadow = true;
        cubbyGroup.add(binder);

        // White spine label facing classroom (+Z locally)
        const label = new THREE.Mesh(
          track(new THREE.BoxGeometry(bW * 0.65, 0.052, 0.004)),
          spineLabelMat,
        );
        label.position.set(bx + (tilt !== 0 ? 0.028 : 0), bH * 0.64, bD + 0.031);
        label.rotation.z = tilt;
        cubbyGroup.add(label);
      }
    } else if (slot.content === 'books') {
      const count = 6;
      for (let i = 0; i < count; i++) {
        const tW = 0.028 + (i % 3) * 0.006;
        const tH = 0.21 + ((i * 5 + sIdx) % 4) * 0.016;
        const tD = 0.21;
        const mat = binderMats[(i * 2 + sIdx) % binderMats.length];
        const bx = -0.145 + i * 0.04;
        const tilt = i === count - 1 ? -0.14 : 0;
        const book = new THREE.Mesh(track(new THREE.BoxGeometry(tW, tH, tD)), mat);
        book.position.set(bx + (tilt !== 0 ? 0.022 : 0), tH / 2, tD / 2 + 0.04);
        book.rotation.z = tilt;
        book.castShadow = true;
        book.receiveShadow = true;
        cubbyGroup.add(book);
      }
    } else if (slot.content === 'bookStack') {
      // Horizontal stack of textbooks + shallow wooden organizer tray
      const tray = new THREE.Mesh(
        track(new THREE.BoxGeometry(0.32, 0.036, 0.26)),
        trimWoodMat,
      );
      tray.position.set(0, 0.018, 0.16);
      tray.castShadow = true;
      tray.receiveShadow = true;
      cubbyGroup.add(tray);

      for (let i = 0; i < 4; i++) {
        const bw = 0.24 - (i % 2) * 0.015;
        const bh = 0.026;
        const bd = 0.19;
        const mat = i % 2 === 0 ? binderMats[(sIdx + i) % binderMats.length] : spineLabelMat;
        const stackBook = new THREE.Mesh(track(new THREE.BoxGeometry(bw, bh, bd)), mat);
        stackBook.position.set((i % 2 === 0 ? -0.01 : 0.01), 0.048 + i * 0.027, 0.16);
        stackBook.rotation.y = (i - 1.5) * 0.04;
        stackBook.castShadow = true;
        stackBook.receiveShadow = true;
        cubbyGroup.add(stackBook);
      }
    } else if (slot.content === 'storageBox') {
      const boxW = 0.32;
      const boxH = 0.20;
      const boxD = 0.26;
      const box = new THREE.Mesh(
        track(new THREE.BoxGeometry(boxW, boxH, boxD)),
        boxBodyMat,
      );
      box.position.set(0, boxH / 2, boxD / 2 + 0.035);
      box.castShadow = true;
      box.receiveShadow = true;
      cubbyGroup.add(box);

      const lid = new THREE.Mesh(
        track(new THREE.BoxGeometry(boxW + 0.016, 0.032, boxD + 0.016)),
        boxLidMat,
      );
      lid.position.set(0, boxH + 0.008, boxD / 2 + 0.035);
      lid.castShadow = true;
      cubbyGroup.add(lid);

      const frontTag = new THREE.Mesh(
        track(new THREE.BoxGeometry(0.11, 0.05, 0.005)),
        spineLabelMat,
      );
      frontTag.position.set(0, boxH * 0.54, boxD + 0.038);
      cubbyGroup.add(frontTag);
    } else if (slot.content === 'rolledMaps') {
      // Rolled poster/map cylinders tucked horizontally + 2 upright folders
      const rollGeo = track(new THREE.CylinderGeometry(0.024, 0.024, 0.28, 12));
      const rolls: Array<[number, number, number]> = [
        [-0.08, 0.026, 0.08],
        [-0.02, 0.026, -0.06],
        [-0.05, 0.068, 0.02],
      ];
      for (const [rx, ry, rotY] of rolls) {
        const roll = new THREE.Mesh(rollGeo, paperRollMat);
        roll.rotation.x = Math.PI / 2;
        roll.rotation.z = rotY;
        roll.position.set(rx, ry, 0.18);
        roll.castShadow = true;
        cubbyGroup.add(roll);
      }
      for (let i = 0; i < 2; i++) {
        const folder = new THREE.Mesh(
          track(new THREE.BoxGeometry(0.042, 0.29, 0.24)),
          binderMats[(sIdx + i) % binderMats.length],
        );
        folder.position.set(0.08 + i * 0.05, 0.145, 0.16);
        folder.castShadow = true;
        cubbyGroup.add(folder);
      }
    }

    openStorageShelfGroup.add(cubbyGroup);
  });

  root.add(openStorageShelfGroup);

  return {
    root,
    rearBulletinBoardGroup,
    cleaningLockerGroup,
    openStorageShelfGroup,
  };
}
