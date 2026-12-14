/** Toolbar icon that follows the Settings theme. Drawn at runtime so no extra image files ship. */
const KEY = 'zen-theme';
const SIZES = [16, 32, 48, 128];

function draw(size: number, dark: boolean): ImageData {
  const c = new OffscreenCanvas(size, size);
  const x = c.getContext('2d')!;
  x.scale(size / 128, size / 128);
  const blue = dark ? '#6C8CFF' : '#3B5BFF';
  const tile = new Path2D();
  tile.roundRect(0, 0, 128, 128, 28);
  x.fillStyle = blue;
  x.fill(tile);
  x.lineWidth = 9;
  x.strokeStyle = '#ffffff';
  const a = new Path2D(); a.roundRect(20, 42, 88, 24, 9); x.stroke(a);
  x.globalAlpha = 0.55;
  const b = new Path2D(); b.roundRect(20, 80, 56, 24, 9); x.stroke(b);
  x.globalAlpha = 1;
  const bolt = new Path2D('M84 12L54 60h20l-8 36 38-52H80z');
  x.fillStyle = '#FFD23F';
  x.fill(bolt);
  x.lineWidth = 5;
  x.lineJoin = 'round';
  x.strokeStyle = blue;
  x.stroke(bolt);
  return x.getImageData(0, 0, size, size);
}

export async function applyIcon(): Promise<void> {
  const dark = (await chrome.storage.local.get(KEY))[KEY] === 'dark';
  const imageData: Record<number, ImageData> = {};
  for (const s of SIZES) imageData[s] = draw(s, dark);
  await chrome.action.setIcon({ imageData });
}

export function watchIcon(): void {
  void applyIcon();
  chrome.runtime.onStartup.addListener(() => void applyIcon());
  chrome.runtime.onInstalled.addListener(() => void applyIcon());
  chrome.storage.onChanged.addListener((c, area) => { if (area === 'local' && c[KEY]) void applyIcon(); });
}
