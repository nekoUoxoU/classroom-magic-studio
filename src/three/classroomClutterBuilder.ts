import * as THREE from 'three';
import {
  SCHOOL_EQUIPMENT_LOCATIONS,
  STUDENT_DESK_BAGS,
  type DeskBagAssignment,
} from '../studio/schoolProps';
import {
  CLASSROOM_DESK_COLUMNS,
  CLASSROOM_DESK_ROWS,
  DESK_DIMENSIONS,
  RITUAL_DESK_POS,
} from '../studio/presets';

export interface ClassroomClutterRig {
  root: THREE.Group;
  studentBelongingsGroup: THREE.Group;
  schoolEquipmentGroup: THREE.Group;
  rearLockerPropsGroup: THREE.Group;
  otherDailyPropsGroup: THREE.Group;
}

export function buildClassroomClutter(
  track: <T extends { dispose: () => void }>(item: T) => T,
  mats: {
    wainscotWoodMat: THREE.MeshStandardMaterial;
    trimWoodMat: THREE.MeshStandardMaterial;
    deskWoodMat: THREE.MeshStandardMaterial;
    aluminumFrameMat: THREE.MeshStandardMaterial;
    darkMetalMat: THREE.MeshStandardMaterial;
  },
): ClassroomClutterRig {
  const root = new THREE.Group();
  root.name = 'ClassroomClutterRoot';

  const studentBelongingsGroup = new THREE.Group();
  studentBelongingsGroup.name = 'StudentBelongingsGroup';

  const schoolEquipmentGroup = new THREE.Group();
  schoolEquipmentGroup.name = 'SchoolEquipmentGroup';

  const rearLockerPropsGroup = new THREE.Group();
  rearLockerPropsGroup.name = 'RearLockerPropsGroup';

  const otherDailyPropsGroup = new THREE.Group();
  otherDailyPropsGroup.name = 'OtherDailyPropsGroup';

  root.add(studentBelongingsGroup);
  root.add(schoolEquipmentGroup);
  root.add(rearLockerPropsGroup);
  root.add(otherDailyPropsGroup);

  // =========================================================================
  // 1. STUDENT BELONGINGS (Desk Side Bags, Umbrellas, Totes, Backpacks)
  // =========================================================================
  // Color palettes for student bags
  const backpackColors = [0x223654, 0x1b1d22, 0x3d4b36, 0x5a2a33];
  const backpackMats = backpackColors.map((c) =>
    track(new THREE.MeshStandardMaterial({ color: c, roughness: 0.72 })),
  );

  const schoolBagColors = [0x1c273a, 0x3e271a, 0x1f2125];
  const schoolBagMats = schoolBagColors.map((c) =>
    track(new THREE.MeshStandardMaterial({ color: c, roughness: 0.58, metalness: 0.05 })),
  );

  const toteColors = [0xe7e2d4, 0x587ea3, 0x273b56];
  const toteMats = toteColors.map((c) =>
    track(new THREE.MeshStandardMaterial({ color: c, roughness: 0.88 })),
  );

  const sportsColors = [0x222428, 0x264c84];
  const sportsMats = sportsColors.map((c) =>
    track(new THREE.MeshStandardMaterial({ color: c, roughness: 0.65 })),
  );

  const umbrellaColors = [0xe6ecf0, 0x223654, 0xdba228];
  const umbrellaMats = umbrellaColors.map((c, i) =>
    track(
      new THREE.MeshStandardMaterial({
        color: c,
        roughness: 0.42,
        transparent: i === 0,
        opacity: i === 0 ? 0.68 : 1.0,
      }),
    ),
  );

  const strapMat = track(new THREE.MeshStandardMaterial({ color: 0x1e2024, roughness: 0.85 }));
  const zipperMat = track(
    new THREE.MeshStandardMaterial({ color: 0xb5bcc4, roughness: 0.35, metalness: 0.7 }),
  );

  // Shared geometries
  const backpackBodyGeo = track(new THREE.BoxGeometry(0.24, 0.34, 0.13));
  const backpackPocketGeo = track(new THREE.BoxGeometry(0.19, 0.16, 0.04));
  const schoolBagBodyGeo = track(new THREE.BoxGeometry(0.34, 0.24, 0.11));
  const schoolBagPocketGeo = track(new THREE.BoxGeometry(0.26, 0.15, 0.025));
  const toteBagGeo = track(new THREE.BoxGeometry(0.27, 0.32, 0.045));
  const sportsDuffelGeo = track(new THREE.CylinderGeometry(0.085, 0.085, 0.36, 14));
  const umbrellaCanopyGeo = track(new THREE.CylinderGeometry(0.020, 0.006, 0.48, 10));
  const standingUmbrellaCanopyGeo = track(new THREE.CylinderGeometry(0.022, 0.007, 0.68, 10));
  const umbrellaHandleGeo = track(new THREE.TorusGeometry(0.022, 0.0055, 6, 14, Math.PI));

  // Build each assigned bag and attach to desk side hook
  const dW = DESK_DIMENSIONS.width;
  const dH = DESK_DIMENSIONS.height;

  STUDENT_DESK_BAGS.forEach((spec) => {
    const colX = CLASSROOM_DESK_COLUMNS[spec.deskCol];
    const rowZ = CLASSROOM_DESK_ROWS[spec.deskRow];

    // Jitter matches classroomBuilder.ts jitter so hook aligns seamlessly
    const jitterX = ((spec.deskRow * 7 + spec.deskCol * 13) % 5 - 2) * 0.008;
    const jitterRot = ((spec.deskRow * 3 + spec.deskCol * 5) % 5 - 2) * 0.008;

    const deskX = colX + jitterX;
    const deskZ = rowZ;

    // Side hook position: right side (+X) or left side (-X)
    const hookSign = spec.side === 'right' ? 1 : -1;
    const hookWorldX = deskX + hookSign * (dW / 2 + 0.008);
    const hookWorldY = dH - 0.08;
    const hookWorldZ = deskZ;

    // Orient bagGroup so local +Z points strictly outward away from the desk side
    const bagGroup = new THREE.Group();
    bagGroup.position.set(hookWorldX, hookWorldY, hookWorldZ);
    bagGroup.rotation.y = jitterRot + (spec.side === 'right' ? Math.PI / 2 : -Math.PI / 2);
    bagGroup.rotation.x = Math.abs(spec.swingRotZ) * 0.6;
    bagGroup.rotation.z = spec.swingRotX;

    if (spec.kind === 'backpack') {
      const mat = backpackMats[spec.variant % backpackMats.length];
      const bp = new THREE.Group();
      bp.position.set(0, -spec.strapLength - 0.17, 0.072);

      const body = new THREE.Mesh(backpackBodyGeo, mat);
      body.castShadow = true;
      body.receiveShadow = true;
      bp.add(body);

      const pocket = new THREE.Mesh(backpackPocketGeo, mat);
      pocket.position.set(0, -0.05, 0.082);
      pocket.castShadow = true;
      bp.add(pocket);

      const zip = new THREE.Mesh(track(new THREE.BoxGeometry(0.17, 0.008, 0.01)), zipperMat);
      zip.position.set(0, 0.04, 0.104);
      bp.add(zip);

      // Top hang loop reaching back to the metal hook
      const strapLoop = new THREE.Mesh(
        track(new THREE.TorusGeometry(0.026, 0.0055, 6, 12, Math.PI)),
        strapMat,
      );
      strapLoop.position.set(0, 0.17 + spec.strapLength * 0.55, -0.052);
      strapLoop.rotation.y = Math.PI / 2;
      bp.add(strapLoop);

      bagGroup.add(bp);
    } else if (spec.kind === 'schoolBag') {
      const mat = schoolBagMats[spec.variant % schoolBagMats.length];
      const sb = new THREE.Group();
      sb.position.set(0, -spec.strapLength - 0.12, 0.062);

      const body = new THREE.Mesh(schoolBagBodyGeo, mat);
      body.castShadow = true;
      body.receiveShadow = true;
      sb.add(body);

      const frontPkt = new THREE.Mesh(schoolBagPocketGeo, mat);
      frontPkt.position.set(0, -0.02, 0.065);
      frontPkt.castShadow = true;
      sb.add(frontPkt);

      // Twin carrying handle straps reaching hook
      for (const sx of [-0.045, 0.045]) {
        const handle = new THREE.Mesh(
          track(new THREE.TorusGeometry(0.045, 0.005, 6, 14, Math.PI)),
          strapMat,
        );
        handle.position.set(sx, 0.12 + spec.strapLength * 0.45, -0.042);
        sb.add(handle);
      }

      bagGroup.add(sb);
    } else if (spec.kind === 'toteBag') {
      const mat = toteMats[spec.variant % toteMats.length];
      const tb = new THREE.Group();
      tb.position.set(0, -spec.strapLength - 0.16, 0.032);

      const body = new THREE.Mesh(toteBagGeo, mat);
      body.castShadow = true;
      body.receiveShadow = true;
      tb.add(body);

      const handle = new THREE.Mesh(
        track(new THREE.TorusGeometry(0.042, 0.004, 6, 12, Math.PI)),
        strapMat,
      );
      handle.position.set(0, 0.16 + spec.strapLength * 0.45, -0.018);
      tb.add(handle);

      bagGroup.add(tb);
    } else if (spec.kind === 'sportsBag') {
      const mat = sportsMats[spec.variant % sportsMats.length];
      const spb = new THREE.Group();
      spb.position.set(0, -spec.strapLength - 0.09, 0.092);

      const duffel = new THREE.Mesh(sportsDuffelGeo, mat);
      duffel.rotation.z = Math.PI / 2;
      duffel.castShadow = true;
      duffel.receiveShadow = true;
      spb.add(duffel);

      const handle = new THREE.Mesh(
        track(new THREE.TorusGeometry(0.048, 0.005, 6, 14, Math.PI)),
        strapMat,
      );
      handle.position.set(0, 0.085 + spec.strapLength * 0.45, -0.068);
      spb.add(handle);

      bagGroup.add(spb);
    } else if (spec.kind === 'umbrella') {
      const mat = umbrellaMats[spec.variant % umbrellaMats.length];
      const um = new THREE.Group();
      // Compact 0.54m umbrella hangs cleanly above floor (hookY = 0.65m -> tip at +0.11m)
      um.position.set(0, -0.27, 0.025);

      const canopy = new THREE.Mesh(umbrellaCanopyGeo, mat);
      canopy.position.y = -0.03;
      canopy.castShadow = true;
      um.add(canopy);

      const shaft = new THREE.Mesh(
        track(new THREE.CylinderGeometry(0.0045, 0.0045, 0.52, 8)),
        mats.aluminumFrameMat,
      );
      shaft.position.y = -0.01;
      um.add(shaft);

      const handle = new THREE.Mesh(umbrellaHandleGeo, strapMat);
      handle.position.set(0, 0.25, -0.018);
      handle.rotation.y = Math.PI / 2;
      um.add(handle);

      bagGroup.add(um);
    }

    studentBelongingsGroup.add(bagGroup);
  });

  // =========================================================================
  // 2. SCHOOL EQUIPMENT (Trash Cans, Umbrella Stand, Stacked Spare Chairs)
  // =========================================================================
  // --- 2A. Dual Sorting Trash Cans in Classroom Corner ---
  const tcLoc = SCHOOL_EQUIPMENT_LOCATIONS.trashCans;
  const trashCanGroup = new THREE.Group();
  trashCanGroup.position.set(tcLoc.x, tcLoc.y, tcLoc.z);

  const binBodyMat = track(new THREE.MeshStandardMaterial({ color: 0xe6e3dc, roughness: 0.65 }));
  const binGreenLidMat = track(new THREE.MeshStandardMaterial({ color: 0x3d704d, roughness: 0.55 }));
  const binBlueLidMat = track(new THREE.MeshStandardMaterial({ color: 0x2e5987, roughness: 0.55 }));

  const binBodyGeo = track(new THREE.BoxGeometry(0.28, 0.52, 0.34));
  const binLidGeo = track(new THREE.BoxGeometry(0.295, 0.075, 0.355));
  const binFlapGeo = track(new THREE.BoxGeometry(0.18, 0.012, 0.16));

  for (let b = 0; b < 2; b++) {
    const bZ = (b - 0.5) * 0.38;
    const body = new THREE.Mesh(binBodyGeo, binBodyMat);
    body.position.set(0, 0.26, bZ);
    body.castShadow = true;
    body.receiveShadow = true;
    trashCanGroup.add(body);

    const lidMat = b === 0 ? binGreenLidMat : binBlueLidMat;
    const lid = new THREE.Mesh(binLidGeo, lidMat);
    lid.position.set(0, 0.555, bZ);
    lid.castShadow = true;
    trashCanGroup.add(lid);

    const flap = new THREE.Mesh(binFlapGeo, binBodyMat);
    flap.position.set(0, 0.595, bZ);
    flap.rotation.x = 0.2;
    trashCanGroup.add(flap);
  }
  schoolEquipmentGroup.add(trashCanGroup);

  // --- 2B. Slotted Umbrella Stand near Front Entrance ---
  const usLoc = SCHOOL_EQUIPMENT_LOCATIONS.umbrellaStand;
  const umbrellaStandGroup = new THREE.Group();
  umbrellaStandGroup.position.set(usLoc.x, usLoc.y, usLoc.z);

  const standTray = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.38, 0.038, 0.24)),
    mats.aluminumFrameMat,
  );
  standTray.position.y = 0.019;
  standTray.castShadow = true;
  umbrellaStandGroup.add(standTray);

  const standRailTop = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.38, 0.024, 0.24)),
    mats.aluminumFrameMat,
  );
  standRailTop.position.y = 0.46;
  standRailTop.castShadow = true;
  umbrellaStandGroup.add(standRailTop);

  // 4 corner metal legs
  const standLegGeo = track(new THREE.BoxGeometry(0.016, 0.46, 0.016));
  for (const sx of [-0.18, 0.18]) {
    for (const sz of [-0.11, 0.11]) {
      const leg = new THREE.Mesh(standLegGeo, mats.aluminumFrameMat);
      leg.position.set(sx, 0.23, sz);
      standLegGroup: umbrellaStandGroup.add(leg);
    }
  }

  // 4 umbrellas resting upright inside stand
  const standingUmbrellaColors = [0x223654, 0xe4e8ec, 0x1b1d22, 0xdba228];
  for (let u = 0; u < 4; u++) {
    const umbGroup = new THREE.Group();
    const ux = (u % 2 === 0 ? -0.08 : 0.08) + (u * 0.01);
    const uz = (u < 2 ? -0.04 : 0.04);
    umbGroup.position.set(ux, 0.03, uz);
    umbGroup.rotation.z = (u % 2 === 0 ? 0.06 : -0.06);
    umbGroup.rotation.x = (u < 2 ? 0.05 : -0.05);

    const mat = track(
      new THREE.MeshStandardMaterial({
        color: standingUmbrellaColors[u],
        roughness: 0.45,
        transparent: u === 1,
        opacity: u === 1 ? 0.7 : 1.0,
      }),
    );
    const canopy = new THREE.Mesh(standingUmbrellaCanopyGeo, mat);
    canopy.position.y = 0.38;
    canopy.castShadow = true;
    umbGroup.add(canopy);

    const shaft = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.005, 0.005, 0.82, 8)),
      mats.aluminumFrameMat,
    );
    shaft.position.y = 0.44;
    umbGroup.add(shaft);

    const handle = new THREE.Mesh(umbrellaHandleGeo, strapMat);
    handle.position.set(0.024, 0.84, 0);
    handle.rotation.z = -Math.PI / 2;
    umbGroup.add(handle);

    umbrellaStandGroup.add(umbGroup);
  }
  schoolEquipmentGroup.add(umbrellaStandGroup);

  // --- 2C. Stack of 3 Spare Wooden Chairs along Corridor Wall ---
  const scLoc = SCHOOL_EQUIPMENT_LOCATIONS.spareChairs;
  const spareChairsGroup = new THREE.Group();
  spareChairsGroup.position.set(scLoc.x, scLoc.y, scLoc.z);
  // +Math.PI / 2 puts backrest (+Z local) against the +X corridor wall, seat opening toward classroom (-X)
  spareChairsGroup.rotation.y = Math.PI / 2;

  const chairSeatGeo = track(new THREE.BoxGeometry(0.40, 0.022, 0.39));
  const chairBackGeo = track(new THREE.BoxGeometry(0.40, 0.19, 0.022));
  const chairLegFrontGeo = track(new THREE.CylinderGeometry(0.011, 0.011, 0.43, 8));
  const chairLegBackGeo = track(new THREE.CylinderGeometry(0.011, 0.011, 0.77, 8));

  for (let c = 0; c < 3; c++) {
    const yLift = c * 0.075;
    const chairGroup = new THREE.Group();
    chairGroup.position.set(0, yLift, -c * 0.015);

    const seat = new THREE.Mesh(chairSeatGeo, mats.deskWoodMat);
    seat.position.set(0, 0.43, 0);
    seat.castShadow = true;
    seat.receiveShadow = true;
    chairGroup.add(seat);

    const backrest = new THREE.Mesh(chairBackGeo, mats.deskWoodMat);
    backrest.position.set(0, 0.71, 0.185);
    backrest.rotation.x = -0.06;
    backrest.castShadow = true;
    chairGroup.add(backrest);

    for (const sx of [-0.18, 0.18]) {
      const fLeg = new THREE.Mesh(chairLegFrontGeo, mats.darkMetalMat);
      fLeg.position.set(sx, 0.215, -0.17);
      fLeg.castShadow = true;
      chairGroup.add(fLeg);

      const bLeg = new THREE.Mesh(chairLegBackGeo, mats.darkMetalMat);
      bLeg.position.set(sx, 0.385, 0.175);
      bLeg.castShadow = true;
      chairGroup.add(bLeg);
    }
    spareChairsGroup.add(chairGroup);
  }
  schoolEquipmentGroup.add(spareChairsGroup);

  // =========================================================================
  // 3. REAR LOCKER PROPS (Cardboard Boxes, Sports Bags & Items in Cubbies)
  // =========================================================================
  // --- 3A. Stacked Cardboard Storage Boxes in Rear Corner ---
  const cbLoc = SCHOOL_EQUIPMENT_LOCATIONS.cardboardBoxStack;
  const cardboardGroup = new THREE.Group();
  cardboardGroup.position.set(cbLoc.x, cbLoc.y, cbLoc.z);

  const cardboardMat = track(
    new THREE.MeshStandardMaterial({ color: 0xc8aa78, roughness: 0.92, metalness: 0.02 }),
  );
  const tapeMat = track(new THREE.MeshStandardMaterial({ color: 0xb59258, roughness: 0.6 }));

  // Bottom box
  const box1 = new THREE.Mesh(track(new THREE.BoxGeometry(0.44, 0.28, 0.34)), cardboardMat);
  box1.position.set(0, 0.14, 0);
  box1.castShadow = true;
  box1.receiveShadow = true;
  cardboardGroup.add(box1);

  const tape1 = new THREE.Mesh(track(new THREE.BoxGeometry(0.442, 0.045, 0.05)), tapeMat);
  tape1.position.set(0, 0.281, 0);
  cardboardGroup.add(tape1);

  // Top box (slightly rotated)
  const box2 = new THREE.Mesh(track(new THREE.BoxGeometry(0.38, 0.24, 0.30)), cardboardMat);
  box2.position.set(-0.02, 0.40, 0.01);
  box2.rotation.y = 0.08;
  box2.castShadow = true;
  box2.receiveShadow = true;
  cardboardGroup.add(box2);

  const tape2 = new THREE.Mesh(track(new THREE.BoxGeometry(0.382, 0.042, 0.045)), tapeMat);
  tape2.position.set(-0.02, 0.521, 0.01);
  tape2.rotation.y = 0.08;
  cardboardGroup.add(tape2);

  rearLockerPropsGroup.add(cardboardGroup);

  // --- 3B. Student Bags & Items on Top of and in Front of Rear Cubby Lockers ---
  // Locker top trim surface is at y = 1.053, z = [6.00..6.42] (clear of openStorageShelf at x >= 1.75)
  // Floor front of lockers is at y = 0, z = 5.80 (clear of last row chairs at z <= 4.98)
  const cubbyPropsCoords: Array<{ x: number; y: number; z: number; rotY: number; type: 'sports' | 'bag' | 'ball' | 'tray' }> = [
    { x: -3.55, y: 1.135, z: 6.18, rotY: 0.14, type: 'sports' },
    { x: -0.02, y: 1.16, z: 6.19, rotY: -0.18, type: 'bag' },
    { x: 0.65, y: 1.158, z: 6.20, rotY: 0.0, type: 'ball' },
    { x: 1.28, y: 1.075, z: 6.18, rotY: 0.08, type: 'tray' },
    { x: -2.75, y: 0.085, z: 5.82, rotY: -0.22, type: 'sports' },
    { x: 0.42, y: 0.11, z: 5.84, rotY: 0.25, type: 'bag' },
  ];

  const ballMat = track(
    new THREE.MeshStandardMaterial({ color: 0xdb7728, roughness: 0.78, metalness: 0.02 }),
  );
  const ballGeo = track(new THREE.SphereGeometry(0.105, 16, 16));

  cubbyPropsCoords.forEach((cp, idx) => {
    const itemGroup = new THREE.Group();
    itemGroup.position.set(cp.x, cp.y, cp.z);
    itemGroup.rotation.y = cp.rotY;

    if (cp.type === 'sports') {
      const duffel = new THREE.Mesh(sportsDuffelGeo, sportsMats[idx % sportsMats.length]);
      duffel.rotation.z = Math.PI / 2;
      duffel.scale.set(0.85, 0.85, 0.85);
      duffel.castShadow = true;
      itemGroup.add(duffel);
    } else if (cp.type === 'bag') {
      const bag = new THREE.Mesh(schoolBagBodyGeo, schoolBagMats[idx % schoolBagMats.length]);
      bag.scale.set(0.88, 0.88, 0.88);
      bag.castShadow = true;
      itemGroup.add(bag);
    } else if (cp.type === 'ball') {
      const ball = new THREE.Mesh(ballGeo, ballMat);
      ball.castShadow = true;
      itemGroup.add(ball);
    } else if (cp.type === 'tray') {
      const tray = new THREE.Mesh(track(new THREE.BoxGeometry(0.32, 0.045, 0.26)), mats.trimWoodMat);
      tray.castShadow = true;
      itemGroup.add(tray);
      for (let n = 0; n < 3; n++) {
        const nb = new THREE.Mesh(
          track(new THREE.BoxGeometry(0.24, 0.016, 0.18)),
          toteMats[n % toteMats.length],
        );
        nb.position.set(0, 0.03 + n * 0.018, 0);
        nb.castShadow = true;
        itemGroup.add(nb);
      }
    }
    rearLockerPropsGroup.add(itemGroup);
  });

  // =========================================================================
  // 4. OTHER DAILY PROPS (Attendance Board, Wall Clipboard, Folding Stepladder)
  // =========================================================================
  const attLoc = SCHOOL_EQUIPMENT_LOCATIONS.attendanceRack;
  const attendanceGroup = new THREE.Group();
  attendanceGroup.position.set(attLoc.x, attLoc.y, attLoc.z);

  // Wall-mounted wooden ledge/pocket
  const attLedge = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.06, 0.14, 0.42)),
    mats.wainscotWoodMat,
  );
  attLedge.castShadow = true;
  attLedge.receiveShadow = true;
  attendanceGroup.add(attLedge);

  // Black attendance binder (出席簿)
  const attBinder = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.038, 0.28, 0.21)),
    track(new THREE.MeshStandardMaterial({ color: 0x16181c, roughness: 0.6 })),
  );
  attBinder.position.set(-0.012, 0.08, -0.08);
  attBinder.rotation.z = -0.06;
  attBinder.castShadow = true;
  attendanceGroup.add(attBinder);

  // Wooden clipboard (連絡用バインダー)
  const clipBoard = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.012, 0.31, 0.22)),
    mats.deskWoodMat,
  );
  clipBoard.position.set(-0.016, 0.09, 0.08);
  clipBoard.rotation.z = 0.04;
  clipBoard.castShadow = true;
  attendanceGroup.add(clipBoard);

  const clipPaper = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.004, 0.26, 0.18)),
    track(new THREE.MeshStandardMaterial({ color: 0xf5f3ee, roughness: 0.88 })),
  );
  clipPaper.position.set(-0.024, 0.08, 0.08);
  attendanceGroup.add(clipPaper);

  otherDailyPropsGroup.add(attendanceGroup);

  // Folded Aluminum Stepladder leaning cleanly against corridor wall (+X)
  const ladderGroup = new THREE.Group();
  ladderGroup.position.set(4.78, 0, 0.65);
  ladderGroup.rotation.y = Math.PI / 2;
  ladderGroup.rotation.x = -0.09; // Leans top (+Z local -> +X world) against wall

  const ladderRailGeo = track(new THREE.BoxGeometry(0.024, 0.72, 0.038));
  const ladderStepGeo = track(new THREE.BoxGeometry(0.38, 0.024, 0.075));

  for (const sx of [-0.19, 0.19]) {
    const rail = new THREE.Mesh(ladderRailGeo, mats.aluminumFrameMat);
    rail.position.set(sx, 0.36, 0);
    rail.castShadow = true;
    ladderGroup.add(rail);
  }
  for (const sy of [0.24, 0.48, 0.71]) {
    const step = new THREE.Mesh(ladderStepGeo, mats.aluminumFrameMat);
    step.position.set(0, sy, 0);
    step.castShadow = true;
    ladderGroup.add(step);
  }
  otherDailyPropsGroup.add(ladderGroup);

  return {
    root,
    studentBelongingsGroup,
    schoolEquipmentGroup,
    rearLockerPropsGroup,
    otherDailyPropsGroup,
  };
}
