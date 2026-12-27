import path from 'node:path';
import { test, expect, type Locator, type Page } from '@playwright/test';
import type SignaturePad from '../../src/signature_pad.ts';
import type { Options, PointGroup } from '../../src/signature_pad.ts';
import { face } from '../fixtures/face.ts';
import { square } from '../fixtures/square.ts';

declare global {
  interface Window {
    SignaturePad: typeof SignaturePad;
    pad: SignaturePad;
    canvas: HTMLCanvasElement;
  }
}

const UMD_BUNDLE_PATH = path.resolve(
  import.meta.dirname,
  '../../dist/signature_pad.umd.js',
);

async function initPad(
  page: Page,
  options: Options = {},
  { width = 300, height = 150, dpr = 1 } = {},
): Promise<Locator> {
  await page.setContent(`<!doctype html>
<html>
  <head>
    <style>
      html, body {
        margin: 0;
        padding: 0;
        background: transparent;
      }
      canvas {
        display: block;
        width: ${width}px;
        height: ${height}px;
      }
    </style>
  </head>
  <body>
    <canvas width="${width * dpr}" height="${height * dpr}"></canvas>
  </body>
</html>`);
  await page.addScriptTag({ path: UMD_BUNDLE_PATH });
  await page.evaluate(
    ({ opts, scale }) => {
      const canvas = document.querySelector('canvas') as HTMLCanvasElement;
      if (scale !== 1) {
        const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
        ctx.scale(scale, scale);
      }
      window.canvas = canvas;
      window.pad = new window.SignaturePad(canvas, opts);
    },
    { opts: options, scale: dpr },
  );
  return page.locator('canvas');
}

async function getPixel(
  page: Page,
  x: number,
  y: number,
): Promise<[number, number, number, number]> {
  return page.evaluate(
    ([px, py]) => {
      const ctx = window.canvas.getContext('2d') as CanvasRenderingContext2D;
      const [r, g, b, a] = ctx.getImageData(px, py, 1, 1).data;
      return [r, g, b, a];
    },
    [x, y],
  );
}

async function expectCanvasScreenshot(
  canvas: Locator,
  filename: string,
): Promise<void> {
  await expect(canvas).toHaveScreenshot(filename, {
    omitBackground: true,
    scale: 'device',
  });
}

test('fromData draws strokes and dots', async ({ page }) => {
  const canvas = await initPad(page);
  await page.evaluate((data) => {
    window.pad.fromData(data);
  }, face);

  expect(await getPixel(page, 5, 5)).toEqual([0, 0, 0, 0]);
  await expectCanvasScreenshot(canvas, 'from-data-face.png');
});

test('fromData clears previous drawing by default', async ({ page }) => {
  const canvas = await initPad(page);
  await page.evaluate(
    ({ initial, next }) => {
      window.pad.fromData(initial);
      window.pad.fromData(next);
    },
    { initial: face, next: square },
  );

  await expectCanvasScreenshot(canvas, 'from-data-clears-canvas.png');
});

test('fromData preserves previous drawing when clear is false', async ({
  page,
}) => {
  const canvas = await initPad(page);
  await page.evaluate(
    ({ initial, next }) => {
      window.pad.fromData(initial);
      window.pad.fromData(next, { clear: false });
    },
    { initial: face, next: square },
  );

  await expectCanvasScreenshot(canvas, 'from-data-does-not-clear-canvas.png');
});

test('applies custom backgroundColor and penColor', async ({ page }) => {
  const canvas = await initPad(page, {
    backgroundColor: 'rgb(255, 255, 255)',
    penColor: 'rgb(0, 102, 204)',
  });
  await page.evaluate((data) => {
    window.pad.fromData(
      data.map((group) => {
        const rest = { ...group } as Partial<PointGroup>;
        delete rest.penColor;
        return rest as PointGroup;
      }),
    );
  }, face);

  expect(await getPixel(page, 5, 5)).toEqual([255, 255, 255, 255]);
  expect(await getPixel(page, 125, 54)).toEqual([0, 102, 204, 255]);
  await expectCanvasScreenshot(canvas, 'background-and-pen-color.png');
});

test('clear removes strokes and fills backgroundColor', async ({ page }) => {
  const canvas = await initPad(page, {
    backgroundColor: 'rgb(240, 248, 255)',
  });
  await page.evaluate((data) => {
    window.pad.fromData(data);
    window.pad.clear();
  }, face);

  expect(await getPixel(page, 125, 54)).toEqual([240, 248, 255, 255]);
  await expectCanvasScreenshot(canvas, 'clear-with-background-color.png');
});

test('eraser stroke removes painted pixels', async ({ page }) => {
  const canvas = await initPad(page);
  const eraseGroup: PointGroup = {
    penColor: 'black',
    dotSize: 8,
    minWidth: 8,
    maxWidth: 8,
    velocityFilterWeight: 0,
    compositeOperation: 'destination-out',
    points: [65, 75, 85, 95, 105, 115].map((y, index) => ({
      x: 150,
      y,
      pressure: 0,
      time: 1000 + index * 20,
    })),
  };

  await page.evaluate(
    ({ initial, erase }) => {
      window.pad.fromData(initial);
      window.pad.fromData([erase], { clear: false });
    },
    { initial: face, erase: eraseGroup },
  );

  expect(await getPixel(page, 150, 94)).toEqual([0, 0, 0, 0]);
  await expectCanvasScreenshot(canvas, 'erase-stroke.png');
});

test('redraw draws strokes on top of a fromDataURL background image', async ({
  page,
}) => {
  const canvas = await initPad(page);
  await page.evaluate(async (data) => {
    const bgCanvas = document.createElement('canvas');
    bgCanvas.width = 300;
    bgCanvas.height = 150;
    const bgCtx = bgCanvas.getContext('2d') as CanvasRenderingContext2D;
    bgCtx.fillStyle = 'rgb(255, 245, 200)';
    bgCtx.fillRect(0, 0, 300, 150);
    bgCtx.fillStyle = 'rgb(230, 215, 160)';
    bgCtx.fillRect(0, 60, 300, 30);
    const bgDataUrl = bgCanvas.toDataURL('image/png');

    await window.pad.fromDataURL(bgDataUrl);
    window.pad.fromData(data, { clear: false });
    window.pad.redraw();
  }, face);

  await expect.poll(() => getPixel(page, 125, 54)).toEqual([0, 0, 0, 255]);
  await expectCanvasScreenshot(canvas, 'redraw-with-background-image.png');
});

test('toSVG stretches the background image like fromDataURL', async ({
  page,
}) => {
  await initPad(page);
  await page.evaluate(async () => {
    // A square image on a 2:1 canvas
    const square = document.createElement('canvas');
    square.width = 10;
    square.height = 10;
    const ctx = square.getContext('2d') as CanvasRenderingContext2D;
    ctx.fillStyle = 'rgb(255, 0, 0)';
    ctx.fillRect(0, 0, 10, 10);
    await window.pad.fromDataURL(square.toDataURL());
  });
  expect(await getPixel(page, 20, 75)).toEqual([255, 0, 0, 255]);

  await page.evaluate(async () => {
    const image = new Image();
    image.src = window.pad.toDataURL('image/svg+xml', { includeDataUrl: true });
    await image.decode();
    window.pad.clear();
    const ctx = window.canvas.getContext('2d') as CanvasRenderingContext2D;
    ctx.drawImage(image, 0, 0);
  });
  expect(await getPixel(page, 20, 75)).toEqual([255, 0, 0, 255]);
});

test('renders strokes drawn with mouse input', async ({ page }) => {
  const canvas = await initPad(page, {
    throttle: 0,
    velocityFilterWeight: 0,
    minWidth: 2,
    maxWidth: 2,
    penColor: 'black',
  });

  await page.mouse.move(30, 110);
  await page.mouse.down();
  for (const [x, y] of [
    [90, 40],
    [150, 110],
    [210, 40],
    [270, 110],
  ]) {
    await page.mouse.move(x, y, { steps: 6 });
  }
  await page.mouse.up();

  await expectCanvasScreenshot(canvas, 'user-mouse-draw.png');
});

test.describe('high DPI', () => {
  test.use({ deviceScaleFactor: 2 });

  test('renders crisply at deviceScaleFactor 2', async ({ page }) => {
    const canvas = await initPad(page, {}, { width: 300, height: 150, dpr: 2 });
    await page.evaluate((data) => {
      window.pad.fromData(data);
    }, face);

    await expectCanvasScreenshot(canvas, 'high-dpi-face.png');
  });
});
