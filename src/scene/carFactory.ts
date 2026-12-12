import * as THREE from 'three';
import { createLicensePlateTexture } from './textures';

export interface CarMeshHandle {
  group: THREE.Group;
  wheels: THREE.Mesh[];
  headlights: THREE.Mesh[];
  taillights: THREE.Mesh[];
  clickableParts: THREE.Object3D[];
}

export function createCarMesh(colorHex: number, isEV = false, plate = 'B 1234 ABC'): CarMeshHandle {
  const group = new THREE.Group();

  // Chassis lower body
  const bodyGeo = new THREE.BoxGeometry(1.62, 0.56, 3.35);
  const bodyMat = new THREE.MeshStandardMaterial({
    color: colorHex,
    roughness: 0.3,
    metalness: 0.25,
  });
  const body = new THREE.Mesh(bodyGeo, bodyMat);
  body.position.y = 0.52;
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  // Cabin
  const cabinGeo = new THREE.BoxGeometry(1.38, 0.46, 1.75);
  const cabinMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.15,
    metalness: 0.4,
  });
  const cabin = new THREE.Mesh(cabinGeo, cabinMat);
  cabin.position.set(0, 0.98, -0.15);
  cabin.castShadow = true;
  group.add(cabin);

  // Roof top accent matching body
  const roofGeo = new THREE.BoxGeometry(1.3, 0.08, 1.38);
  const roof = new THREE.Mesh(roofGeo, bodyMat);
  roof.position.set(0, 1.22, -0.18);
  roof.castShadow = true;
  group.add(roof);

  // Wheels (4)
  const wheelGeo = new THREE.CylinderGeometry(0.3, 0.3, 0.22, 16);
  wheelGeo.rotateZ(Math.PI / 2);
  const wheelMat = new THREE.MeshStandardMaterial({
    color: 0x111827,
    roughness: 0.85,
  });

  const wheelPositions: [number, number, number][] = [
    [-0.82, 0.3, 1.0],
    [0.82, 0.3, 1.0],
    [-0.82, 0.3, -1.0],
    [0.82, 0.3, -1.0],
  ];
  const wheels: THREE.Mesh[] = [];
  for (const [wx, wy, wz] of wheelPositions) {
    const w = new THREE.Mesh(wheelGeo, wheelMat);
    w.position.set(wx, wy, wz);
    w.castShadow = true;
    group.add(w);
    wheels.push(w);
  }

  // Headlights (+Z front)
  const hlGeo = new THREE.BoxGeometry(0.32, 0.12, 0.06);
  const hlMat = new THREE.MeshStandardMaterial({
    color: 0xfef9c3,
    emissive: 0xfef08a,
    emissiveIntensity: 0.9,
  });
  const headlights: THREE.Mesh[] = [];
  for (const sx of [-0.52, 0.52]) {
    const hl = new THREE.Mesh(hlGeo, hlMat);
    hl.position.set(sx, 0.54, 1.68);
    group.add(hl);
    headlights.push(hl);
  }

  // Taillights (-Z rear)
  const tlGeo = new THREE.BoxGeometry(0.32, 0.12, 0.06);
  const tlMat = new THREE.MeshStandardMaterial({
    color: 0xfca5a5,
    emissive: 0xef4444,
    emissiveIntensity: 0.85,
  });
  const taillights: THREE.Mesh[] = [];
  for (const sx of [-0.52, 0.52]) {
    const tl = new THREE.Mesh(tlGeo, tlMat);
    tl.position.set(sx, 0.56, -1.68);
    group.add(tl);
    taillights.push(tl);
  }

  // EV badge strip on hood if EV
  if (isEV) {
    const evStripGeo = new THREE.BoxGeometry(0.7, 0.04, 0.12);
    const evStripMat = new THREE.MeshStandardMaterial({
      color: 0x2dd4bf,
      emissive: 0x14b8a6,
      emissiveIntensity: 1.2,
    });
    const evStrip = new THREE.Mesh(evStripGeo, evStripMat);
    evStrip.position.set(0, 0.81, 1.15);
    group.add(evStrip);
  }

  // License Plates (Front +Z and Rear -Z)
  const plateTex = createLicensePlateTexture(plate, isEV);
  const plateMat = new THREE.MeshBasicMaterial({ map: plateTex });
  const plateGeo = new THREE.PlaneGeometry(0.66, 0.21);

  const frontPlate = new THREE.Mesh(plateGeo, plateMat);
  frontPlate.position.set(0, 0.36, 1.685);
  group.add(frontPlate);

  const rearPlate = new THREE.Mesh(plateGeo, plateMat);
  rearPlate.position.set(0, 0.36, -1.685);
  rearPlate.rotation.y = Math.PI;
  group.add(rearPlate);

  return {
    group,
    wheels,
    headlights,
    taillights,
    clickableParts: [body, cabin, roof, frontPlate, rearPlate],
  };
}
