/**
 * The Java → skills transition: marked sample papers. A dozen small exam sheets (ruled
 * lines, brush writing, vermilion ticks; no names or marks) blow out of the Java book
 * like petals, tumble ahead of the camera down the path, and settle into the ema rack.
 *
 * The world places them each frame (pose); this module draws them.
 */
import {
  CanvasTexture,
  Color,
  DoubleSide,
  Group,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  SRGBColorSpace,
} from 'three';

export interface SamplePapers {
  readonly group: Group;
  readonly sheets: readonly Mesh[];
  setOpacity(amount: number): void;
  setNight(amount: number): void;
  dispose(): void;
}

export const PAPER_COUNT = 12;

/** A sheet of marked work: a header box, ruled lines with writing, ticks and one cross. */
function paperTexture(): CanvasTexture | null {
  if (typeof document === 'undefined' || typeof CanvasRenderingContext2D === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 192;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = '#fbf4e3';
  ctx.fillRect(0, 0, 192, 256);
  // Faint ruled lines and a margin.
  ctx.strokeStyle = 'rgba(70, 110, 150, 0.28)';
  ctx.lineWidth = 1;
  for (let y = 52; y < 248; y += 14) {
    ctx.beginPath();
    ctx.moveTo(10, y);
    ctx.lineTo(182, y);
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(190, 60, 50, 0.4)';
  ctx.beginPath();
  ctx.moveTo(26, 40);
  ctx.lineTo(26, 250);
  ctx.stroke();
  // The header box.
  ctx.strokeStyle = 'rgba(40, 30, 30, 0.55)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(12, 10, 168, 24);
  // Brush writing.
  ctx.strokeStyle = 'rgba(38, 30, 36, 0.8)';
  ctx.lineCap = 'round';
  let seed = 7;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let y = 49; y < 240; y += 14) {
    let x = 32;
    const end = 120 + rand() * 54;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(x, y);
    while (x < end) {
      x += 4 + rand() * 8;
      ctx.lineTo(x, y - 1 - rand() * 3);
    }
    ctx.stroke();
  }
  // The marker's vermilion ticks (and one cross) in the margin.
  ctx.strokeStyle = '#c0321f';
  ctx.lineWidth = 3;
  for (let i = 0; i < 6; i++) {
    const y = 60 + i * 30;
    ctx.beginPath();
    if (i === 3) {
      ctx.moveTo(8, y - 7); ctx.lineTo(20, y + 3);
      ctx.moveTo(20, y - 7); ctx.lineTo(8, y + 3);
    } else {
      ctx.moveTo(7, y - 2); ctx.lineTo(12, y + 3); ctx.lineTo(21, y - 9);
    }
    ctx.stroke();
  }
  // A circled tick at the top corner.
  ctx.beginPath();
  ctx.arc(160, 22, 9, 0, Math.PI * 2);
  ctx.moveTo(155, 22); ctx.lineTo(159, 26); ctx.lineTo(166, 17);
  ctx.stroke();
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

export function createSamplePapers(): SamplePapers {
  const group = new Group();
  const texture = paperTexture();
  const material = new MeshStandardMaterial({
    color: new Color(1, 0.96, 0.88),
    map: texture,
    emissive: new Color(0.6, 0.5, 0.36),
    emissiveMap: texture,
    emissiveIntensity: 0.3,
    roughness: 0.9,
    side: DoubleSide,
    transparent: true,
    opacity: 0,
  });
  // (A slight curl across the sheet, so it catches the light as it tumbles.)
  const geometry = new PlaneGeometry(0.3, 0.4, 4, 1);
  const position = geometry.getAttribute('position');
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i);
    position.setZ(i, 0.06 * (x / 0.15) ** 2);
  }
  geometry.computeVertexNormals();
  const sheets: Mesh[] = [];
  for (let i = 0; i < PAPER_COUNT; i++) {
    const sheet = new Mesh(geometry, material);
    sheet.renderOrder = 10;
    sheets.push(sheet);
    group.add(sheet);
  }
  group.visible = false;

  return {
    group,
    sheets,
    setOpacity(amount) {
      material.opacity = amount;
      group.visible = amount > 0.001;
    },
    setNight(amount) {
      // Lantern-lit at night: the paper glows warmly enough to read against the dark.
      material.emissiveIntensity = 0.3 + 0.9 * amount;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
      texture?.dispose();
    },
  };
}
