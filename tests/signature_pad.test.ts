import {
  describe,
  it,
  beforeEach,
  afterEach,
  mock,
  type TestContext,
} from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import SignaturePad from '../src/signature_pad.ts';
import type { Options, PointGroup } from '../src/signature_pad.ts';
import { face } from './fixtures/face.ts';
import { square } from './fixtures/square.ts';

const SNAPSHOT_DIR = path.join(import.meta.dirname, 'snapshots');
const SVG_DATA_URL_PREFIX = 'data:image/svg+xml;base64,';

function formatSvg(svg: string): string {
  return `${svg.replace(/></g, '>\n<')}\n`;
}

function assertSvgSnapshot(t: TestContext, svg: string, filename: string) {
  t.assert.fileSnapshot(svg, path.join(SNAPSHOT_DIR, `${filename}.svg`), {
    serializers: [formatSvg],
  });
}

function assertSvgDataUrlSnapshot(
  t: TestContext,
  dataUrl: string,
  filename: string,
) {
  assert.ok(
    dataUrl.startsWith(SVG_DATA_URL_PREFIX),
    'Expected an SVG base64 data URL',
  );
  const svg = atob(dataUrl.slice(SVG_DATA_URL_PREFIX.length));
  assertSvgSnapshot(t, svg, filename);
}

let canvas: HTMLCanvasElement;
const dpr = window.devicePixelRatio;

const twoPointLine: PointGroup[] = [
  {
    penColor: 'black',
    dotSize: 0,
    minWidth: 0.5,
    maxWidth: 2.5,
    velocityFilterWeight: 0.7,
    compositeOperation: 'source-over',
    points: [
      {
        time: 1523730548448,
        x: 20,
        y: 30,
        pressure: 0,
      },
      {
        time: 1523730548657,
        x: 80,
        y: 90,
        pressure: 0,
      },
    ],
  },
];

function changeDevicePixelratio(ratio: number) {
  window.devicePixelRatio = ratio;
  canvas.setAttribute('width', (canvas.width * ratio).toString());
  canvas.setAttribute('height', (canvas.height * ratio).toString());
}

beforeEach(() => {
  window.devicePixelRatio = dpr;
  canvas = document.createElement('canvas');
  canvas.setAttribute('width', '300');
  canvas.setAttribute('height', '150');
});

describe('#constructor', () => {
  it('returns an instance of SignaturePad', () => {
    const pad = new SignaturePad(canvas);

    assert.ok(pad instanceof SignaturePad);
  });

  it("allows to set 'throttle' to 0", () => {
    const pad = new SignaturePad(canvas, { throttle: 0 });

    assert.strictEqual(pad.throttle, 0);
  });

  it("allows to set 'minDistance' to 0", () => {
    const pad = new SignaturePad(canvas, { minDistance: 0 });

    assert.strictEqual(pad.minDistance, 0);
  });

  it("allows to set 'velocityFilterWeight' to 0", () => {
    const pad = new SignaturePad(canvas, { velocityFilterWeight: 0 });

    assert.strictEqual(pad.velocityFilterWeight, 0);
  });

  it("draws a constant width line when 'velocityFilterWeight' is 0", () => {
    const pad = new SignaturePad(canvas, { velocityFilterWeight: 0 });
    // Groups without their own options use the pad options.
    const points = [0, 1, 2, 3, 4].map((i) => ({
      time: 1000 + i,
      x: 10 + i * 40,
      y: 20 + (i % 2) * 50,
      pressure: 0,
    }));
    pad.fromData([{ points } as unknown as PointGroup]);

    const widths = [...pad.toSVG().matchAll(/stroke-width="([^"]+)"/g)].map(
      (m) => m[1],
    );

    assert.ok(widths.length > 0);
    assert.deepStrictEqual(
      widths,
      widths.map(() => (2.5 * 2.25).toFixed(3)),
    );
  });

  it("uses fallback values for options with explicit 'undefined'", () => {
    const opts: Options = {
      dotSize: undefined,
      minWidth: undefined,
      maxWidth: undefined,
      penColor: undefined,
      velocityFilterWeight: undefined,
      compositeOperation: undefined,
      minDistance: undefined,
      backgroundColor: undefined,
      throttle: undefined,
      canvasContextOptions: undefined,
    };

    const exp: Options = {
      dotSize: 0,
      minWidth: 0.5,
      maxWidth: 2.5,
      penColor: 'black',
      velocityFilterWeight: 0.7,
      compositeOperation: 'source-over',
      minDistance: 5,
      backgroundColor: 'rgba(0,0,0,0)',
      throttle: 16,
      canvasContextOptions: {},
    };

    const pad = new SignaturePad(canvas, opts);

    const actual = {
      dotSize: pad.dotSize,
      minWidth: pad.minWidth,
      maxWidth: pad.maxWidth,
      penColor: pad.penColor,
      velocityFilterWeight: pad.velocityFilterWeight,
      compositeOperation: pad.compositeOperation,
      minDistance: pad.minDistance,
      backgroundColor: pad.backgroundColor,
      throttle: pad.throttle,
      canvasContextOptions: pad.canvasContextOptions,
    };

    assert.deepStrictEqual(actual, exp);
  });

  it('disables user selection and touch actions on the canvas', () => {
    new SignaturePad(canvas);

    assert.strictEqual(canvas.style.touchAction, 'none');
    assert.strictEqual(canvas.style.userSelect, 'none');
    assert.strictEqual(canvas.style.webkitUserSelect, 'none');
  });
});

describe('#off', () => {
  it('resets canvas styles for touch action and user selection', () => {
    const pad = new SignaturePad(canvas);
    pad.off();

    assert.strictEqual(canvas.style.touchAction, 'auto');
    assert.strictEqual(canvas.style.userSelect, 'auto');
    assert.strictEqual(canvas.style.webkitUserSelect, 'auto');
  });
});

describe('#redraw', () => {
  it('redraws the canvas', (t) => {
    const pad = new SignaturePad(canvas);
    pad.fromData(face);
    pad.redraw();
    assertSvgSnapshot(t, pad.toSVG(), 'redraw-canvas');
  });

  it('redraws the dataurl with options', (t) => {
    const pad = new SignaturePad(canvas);
    pad.fromData(face);
    const dataUrl = pad.toDataURL('image/svg+xml');
    pad.clear();
    pad.fromDataURL(dataUrl, { width: 100, height: 100 });
    pad.redraw();
    assertSvgSnapshot(
      t,
      pad.toSVG({ includeDataUrl: true }),
      'redraw-dataurl-with-options',
    );
  });
});

describe('#redraw with a background image', () => {
  const RealImage = global.Image;

  afterEach(() => {
    global.Image = RealImage;
  });

  // An image that finishes loading on a later tick, like in a browser.
  function useAsyncImage() {
    class AsyncImage {
      onload: (() => void) | null = null;
      onerror: ((error: unknown) => void) | null = null;
      crossOrigin = '';
      set src(_value: string) {
        setTimeout(() => this.onload?.(), 0);
      }
    }
    global.Image = AsyncImage as unknown as typeof Image;
  }

  it('draws the strokes after the image, not under it', async () => {
    useAsyncImage();
    const pad = new SignaturePad(canvas);
    const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
    const calls: string[] = [];
    ctx.drawImage = () => {
      calls.push('image');
    };
    ctx.fill = () => {
      calls.push('stroke');
    };

    pad.fromData(face);
    const dataUrl = pad.toDataURL('image/png');
    await pad.fromDataURL(dataUrl);
    calls.length = 0;

    pad.redraw();
    await new Promise((resolve) => setTimeout(resolve, 20));

    assert.ok(calls.includes('image'));
    assert.ok(calls.includes('stroke'));
    assert.ok(calls.indexOf('image') < calls.indexOf('stroke'));
    assert.equal(calls.lastIndexOf('image'), calls.indexOf('image'));
    assert.ok(calls.lastIndexOf('stroke') > calls.indexOf('image'));
  });

  it('keeps the data right after redraw()', () => {
    useAsyncImage();
    const pad = new SignaturePad(canvas);
    pad.fromData(face);
    pad.fromDataURL(pad.toDataURL('image/png')).catch(() => {});
    pad.redraw();
    assert.equal(pad.toData().length, face.length);
  });

  it('does not draw the strokes again after clear()', async () => {
    useAsyncImage();
    const pad = new SignaturePad(canvas);
    const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
    pad.fromData(face);
    await pad.fromDataURL(pad.toDataURL('image/png'));
    let fills = 0;
    ctx.fill = () => {
      fills += 1;
    };
    pad.redraw();
    pad.clear();
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(fills, 0);
  });

  it('does not draw an image that finishes loading after clear()', async () => {
    useAsyncImage();
    const pad = new SignaturePad(canvas);
    const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
    let images = 0;
    ctx.drawImage = () => {
      images += 1;
    };

    const loaded = pad.fromDataURL('data:image/png;base64,iVBORw0KGgo=');
    pad.clear();
    await loaded;

    assert.equal(images, 0);
    assert.equal(pad.isEmpty(), true);
  });

  it('draws the image once when redraw() is called while it is loading', async () => {
    useAsyncImage();
    const pad = new SignaturePad(canvas);
    const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
    let images = 0;
    ctx.drawImage = () => {
      images += 1;
    };

    pad.fromDataURL('data:image/png;base64,iVBORw0KGgo=');
    pad.redraw();
    await new Promise((resolve) => setTimeout(resolve, 20));

    assert.equal(images, 1);
  });

  it('paints the image with source-over while the eraser is active', async () => {
    useAsyncImage();
    const pad = new SignaturePad(canvas);
    const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
    const operations: string[] = [];
    ctx.drawImage = () => {
      operations.push(ctx.globalCompositeOperation);
    };

    await pad.fromDataURL('data:image/png;base64,iVBORw0KGgo=');
    pad.compositeOperation = 'destination-out';
    pad.redraw();
    await new Promise((resolve) => setTimeout(resolve, 20));

    assert.deepEqual(operations, ['source-over', 'source-over']);
    assert.equal(ctx.globalCompositeOperation, 'destination-out');
  });
});

describe('#clear', () => {
  it('clears data structures', () => {
    const pad = new SignaturePad(canvas);

    pad.fromData(face);
    assert.strictEqual(pad.isEmpty(), false);

    pad.clear();

    assert.strictEqual(pad.isEmpty(), true);
    assert.deepStrictEqual(pad.toData(), []);
  });

  it('clear should apply erase option to the canvas context', () => {
    const pad = new SignaturePad(canvas);

    pad.fromData(face);
    assert.strictEqual(pad.isEmpty(), false);

    pad.penColor = 'pink';
    pad.compositeOperation = 'destination-out';

    pad.clear();

    const context = canvas.getContext('2d') as CanvasRenderingContext2D;
    assert.strictEqual(context.globalCompositeOperation, 'destination-out');
  });

  it('paints the background color with source-over after an erase stroke', () => {
    const pad = new SignaturePad(canvas, { backgroundColor: 'white' });
    const context = canvas.getContext('2d') as CanvasRenderingContext2D;

    // An eraser stroke leaves 'destination-out' on the context.
    pad.fromData(
      face.map((group) => ({
        ...group,
        compositeOperation: 'destination-out',
      })),
    );
    assert.strictEqual(context.globalCompositeOperation, 'destination-out');

    const operations: string[] = [];
    context.fillRect = () => {
      operations.push(context.globalCompositeOperation);
    };
    pad.clear();

    assert.deepStrictEqual(operations, ['source-over']);
  });
});

describe('#isEmpty', () => {
  it('returns true if pad is empty', () => {
    const pad = new SignaturePad(canvas);

    assert.strictEqual(pad.isEmpty(), true);
  });

  it('returns false if pad is not empty', () => {
    const pad = new SignaturePad(canvas);
    pad.fromData(face);

    assert.strictEqual(pad.isEmpty(), false);
  });
});

describe('#fromData', () => {
  it('clears the canvas', (t) => {
    const pad = new SignaturePad(canvas);
    pad.fromData(face);
    pad.fromData(square);

    assertSvgSnapshot(t, pad.toSVG(), 'from-data-clears-canvas');
  });

  it('does not clear the canvas', (t) => {
    const pad = new SignaturePad(canvas);
    pad.fromData(face);
    pad.fromData(square, { clear: false });

    assertSvgSnapshot(t, pad.toSVG(), 'from-data-does-not-clear-canvas');
  });

  it('uses point group options to calculate line', () => {
    const pad = new SignaturePad(canvas, {
      penColor: 'black',
      dotSize: 1,
      minWidth: 0.5,
      maxWidth: 2.5,
      velocityFilterWeight: 0.7,
    });
    pad.fromData(face);
    const expected = pad.toDataURL('image/svg+xml');

    pad.clear();
    pad.penColor = 'white';
    pad.dotSize = 2;
    pad.minWidth = 5;
    pad.maxWidth = 10;
    pad.velocityFilterWeight = 0.9;

    pad.fromData(face);
    assert.strictEqual(pad.toDataURL('image/svg+xml'), expected);
  });

  it('draws point groups with two points', () => {
    const pad = new SignaturePad(canvas);
    pad.fromData(twoPointLine);
    assert.strictEqual(pad.isEmpty(), false);
  });

  it('draws each stroke up to its last point', () => {
    const pad = new SignaturePad(canvas);
    for (const count of [3, 4, 6]) {
      const points = Array.from({ length: count }, (_, i) => ({
        time: 1000 + i * 10,
        x: 10 + i * 40,
        y: 50,
        pressure: 0.5,
      }));
      pad.fromData([{ points } as unknown as PointGroup]);

      const paths = [...pad.toSVG().matchAll(/ d="([^"]+)"/g)].map((m) => m[1]);
      assert.strictEqual(paths.length, count - 1);
      assert.match(paths[0], /^M 10\.000,50\.000 /);
      assert.match(paths[paths.length - 1], / \d+\.000,50\.000$/);
      assert.ok(
        paths[paths.length - 1].endsWith(` ${points[count - 1].x}.000,50.000`),
        paths[paths.length - 1],
      );
    }
  });
});

describe('#toData', () => {
  it('returns JSON with point groups', () => {
    const pad = new SignaturePad(canvas);
    pad.fromData(face);

    assert.deepStrictEqual(pad.toData(), face);
  });
});

describe('#toDataURL', () => {
  it('returns PNG image by default', () => {
    const pad = new SignaturePad(canvas);
    pad.fromData(face);

    assert.match(pad.toDataURL(), /^data:image\/png/);
  });

  it('returns PNG image in data URL format', () => {
    const pad = new SignaturePad(canvas);
    pad.fromData(face);

    assert.match(pad.toDataURL('image/png'), /^data:image\/png/);
  });

  it('returns SVG image in data URL format', (t) => {
    const pad = new SignaturePad(canvas);
    pad.fromData(face);

    assertSvgDataUrlSnapshot(
      t,
      pad.toDataURL('image/svg+xml'),
      'to-data-url-svg',
    );
  });

  it('returns SVG image in data URL format with high DPI', (t) => {
    changeDevicePixelratio(2);
    const pad = new SignaturePad(canvas);
    pad.fromData(face);

    assertSvgDataUrlSnapshot(
      t,
      pad.toDataURL('image/svg+xml'),
      'to-data-url-svg-high-dpi',
    );
  });

  it('returns SVG image with backgroundColor', (t) => {
    const pad = new SignaturePad(canvas, { backgroundColor: '#fcc' });
    pad.fromData(face);

    assertSvgDataUrlSnapshot(
      t,
      pad.toDataURL('image/svg+xml', { includeBackgroundColor: true }),
      'to-data-url-svg-background-color',
    );
  });

  it('typescript error when not SVG with SVGoptions', () => {
    const pad = new SignaturePad(canvas, { backgroundColor: '#fcc' });
    pad.fromData(face);

    assert.match(
      // @ts-expect-error No ToSVGOptions unless it is an SVG
      pad.toDataURL('image/png', { includeBackgroundColor: true }),
      /^data:image\/png/,
    );
  });
});

describe('#toSVG', () => {
  it('returns SVG image', (t) => {
    const pad = new SignaturePad(canvas);
    pad.fromData(face);

    assertSvgSnapshot(t, pad.toSVG(), 'to-svg');
  });

  it('returns SVG image with high DPI', (t) => {
    changeDevicePixelratio(2);
    const pad = new SignaturePad(canvas);
    pad.fromData(face);

    assertSvgSnapshot(t, pad.toSVG(), 'to-svg-high-dpi');
  });

  it('returns SVG line for point groups with two points', () => {
    const pad = new SignaturePad(canvas);
    pad.fromData([{ ...twoPointLine[0], dotSize: 4 }]);

    const svg = new DOMParser().parseFromString(pad.toSVG(), 'image/svg+xml');
    const line = svg.querySelector('line');

    assert.strictEqual(line?.getAttribute('x1'), '20');
    assert.strictEqual(line?.getAttribute('y1'), '30');
    assert.strictEqual(line?.getAttribute('x2'), '80');
    assert.strictEqual(line?.getAttribute('y2'), '90');
    assert.strictEqual(line?.getAttribute('stroke'), 'black');
    assert.strictEqual(line?.getAttribute('stroke-width'), '8');
    assert.strictEqual(line?.getAttribute('stroke-linecap'), 'round');
  });

  it('stretches the embedded image like fromDataURL', () => {
    const pad = new SignaturePad(canvas);
    pad.fromDataURL('data:image/png;base64,iVBORw0KGgo=');

    const svg = new DOMParser().parseFromString(
      pad.toSVG({ includeDataUrl: true }),
      'image/svg+xml',
    );
    const image = svg.querySelector('image');

    // Attribute names are case-sensitive in SVG.
    assert.strictEqual(image?.getAttribute('preserveAspectRatio'), 'none');
  });

  it('creates every SVG element in the SVG namespace', (t) => {
    const pad = new SignaturePad(canvas, { backgroundColor: '#fcc' });
    pad.fromData(face);
    const createElement = t.mock.method(document, 'createElement');

    pad.toSVG({ includeBackgroundColor: true });

    assert.strictEqual(createElement.mock.callCount(), 0);
  });

  it('returns SVG image with backgroundColor', (t) => {
    const pad = new SignaturePad(canvas, { backgroundColor: '#fcc' });
    pad.fromData(face);

    assertSvgSnapshot(
      t,
      pad.toSVG({ includeBackgroundColor: true }),
      'to-svg-background-color',
    );
  });
});

describe('devicePixelRatio below 1', () => {
  it('toSVG sizes the embedded image like the canvas', () => {
    window.devicePixelRatio = 0.5;
    const pad = new SignaturePad(canvas);
    pad.fromDataURL('data:image/png;base64,iVBORw0KGgo=');

    const svg = new DOMParser().parseFromString(
      pad.toSVG({ includeDataUrl: true }),
      'image/svg+xml',
    );
    const image = svg.querySelector('image');

    assert.strictEqual(image?.getAttribute('width'), '300');
    assert.strictEqual(image?.getAttribute('height'), '150');
  });

  it('fromDataURL draws the image at the canvas size', () => {
    window.devicePixelRatio = 0.5;
    const pad = new SignaturePad(canvas);
    const drawImage = mock.method(
      canvas.getContext('2d')!,
      'drawImage',
      () => {},
    );
    const images: HTMLImageElement[] = [];
    const OriginalImage = global.Image;
    global.Image = class extends OriginalImage {
      constructor() {
        super();
        images.push(this);
      }
    } as typeof Image;
    try {
      pad.fromDataURL('data:image/png;base64,iVBORw0KGgo=');
      images[0].onload?.(new Event('load'));
    } finally {
      global.Image = OriginalImage;
    }

    assert.deepStrictEqual(
      drawImage.mock.calls[0].arguments.slice(1),
      [0, 0, 300, 150],
    );
  });
});

describe('user interactions', () => {
  it('draws a stroke up to its last point', () => {
    const pad = new SignaturePad(canvas, { throttle: 0 });
    const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
    const xs: number[] = [];
    ctx.arc = (x: number) => {
      xs.push(x);
    };

    canvas.dispatchEvent(
      new PointerEvent('pointerdown', {
        pointerId: 1,
        clientX: 20,
        clientY: 50,
        pressure: 1,
        buttons: 1,
      }),
    );
    for (const clientX of [60, 100, 140]) {
      window.dispatchEvent(
        new PointerEvent('pointermove', {
          pointerId: 1,
          clientX,
          clientY: 50,
          pressure: 1,
          buttons: 1,
        }),
      );
    }
    window.dispatchEvent(
      new PointerEvent('pointerup', {
        pointerId: 1,
        clientX: 140,
        clientY: 50,
        pressure: 1,
      }),
    );

    // The segments end just short of the last point (140).
    assert.ok(Math.max(...xs) > 139, `drawn up to ${Math.max(...xs)}`);
    assert.strictEqual(pad.toData()[0].points.length, 4);
  });

  it('draws the same stroke when toSVG() is called while drawing', (t) => {
    t.mock.timers.enable({ apis: ['Date'] });

    const drawStroke = (onUpdate: (pad: SignaturePad) => void) => {
      const canvas = document.createElement('canvas');
      const pad = new SignaturePad(canvas, { throttle: 0 });
      const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
      const arcs: number[][] = [];
      ctx.arc = (x: number, y: number, radius: number) => {
        arcs.push([x, y, radius]);
      };
      pad.addEventListener('afterUpdateStroke', () => onUpdate(pad));

      [20, 60, 80, 140, 150].forEach((clientX, i) => {
        t.mock.timers.setTime(i * 20);
        (i === 0 ? canvas : window).dispatchEvent(
          new PointerEvent(i === 0 ? 'pointerdown' : 'pointermove', {
            pointerId: 1,
            clientX,
            clientY: 50,
            buttons: 1,
          }),
        );
      });
      window.dispatchEvent(
        new PointerEvent('pointerup', {
          pointerId: 1,
          clientX: 180,
          clientY: 50,
        }),
      );

      return arcs;
    };

    const expected = drawStroke(() => {});
    const actual = drawStroke((pad) => pad.toSVG());

    assert.ok(expected.length > 100);
    assert.deepStrictEqual(actual, expected);
  });

  it('allows user to paint on the pad', (t) => {
    const pad = new SignaturePad(canvas);
    canvas.dispatchEvent(
      new PointerEvent('pointerdown', {
        pointerId: 1,
        clientX: 50,
        clientY: 30,
        pressure: 1,
        buttons: 1,
      }),
    );
    window.dispatchEvent(
      new PointerEvent('pointerup', {
        pointerId: 1,
        clientX: 50,
        clientY: 30,
        pressure: 1,
      }),
    );
    canvas.dispatchEvent(
      new PointerEvent('pointerdown', {
        pointerId: 1,
        clientX: 240,
        clientY: 30,
        pressure: 1,
        buttons: 1,
      }),
    );
    window.dispatchEvent(
      new PointerEvent('pointerup', {
        pointerId: 1,
        clientX: 240,
        clientY: 30,
        pressure: 1,
      }),
    );
    canvas.dispatchEvent(
      new PointerEvent('pointerdown', {
        pointerId: 1,
        clientX: 150,
        clientY: 120,
        pressure: 1,
        buttons: 1,
      }),
    );
    window.dispatchEvent(
      new PointerEvent('pointerup', {
        pointerId: 1,
        clientX: 150,
        clientY: 120,
        pressure: 1,
      }),
    );
    assertSvgSnapshot(t, pad.toSVG(), 'user-interactions-paint');
  });

  it('keeps drawing after clear() is called in the middle of a stroke', () => {
    const pad = new SignaturePad(canvas, { throttle: 0 });
    canvas.dispatchEvent(
      new PointerEvent('pointerdown', {
        pointerId: 1,
        clientX: 10,
        clientY: 10,
        pressure: 1,
        buttons: 1,
      }),
    );
    // For example a window resize handler that calls clear() or redraw().
    pad.clear();
    window.dispatchEvent(
      new PointerEvent('pointerup', {
        pointerId: 1,
        clientX: 60,
        clientY: 60,
        pressure: 1,
      }),
    );
    canvas.dispatchEvent(
      new PointerEvent('pointerdown', {
        pointerId: 1,
        clientX: 100,
        clientY: 100,
        pressure: 1,
        buttons: 1,
      }),
    );
    window.dispatchEvent(
      new PointerEvent('pointerup', {
        pointerId: 1,
        clientX: 130,
        clientY: 130,
        pressure: 1,
      }),
    );
    assert.equal(pad.isEmpty(), false);
  });

  it('keeps drawing after redraw() is called in the middle of a stroke', () => {
    const pad = new SignaturePad(canvas, { throttle: 0 });
    canvas.dispatchEvent(
      new PointerEvent('pointerdown', {
        pointerId: 1,
        clientX: 10,
        clientY: 10,
        pressure: 1,
        buttons: 1,
      }),
    );
    // For example the window resize handler of the demo page.
    pad.redraw();
    window.dispatchEvent(
      new PointerEvent('pointerup', {
        pointerId: 1,
        clientX: 60,
        clientY: 60,
        pressure: 1,
      }),
    );
    canvas.dispatchEvent(
      new PointerEvent('pointerdown', {
        pointerId: 1,
        clientX: 100,
        clientY: 100,
        pressure: 1,
        buttons: 1,
      }),
    );
    window.dispatchEvent(
      new PointerEvent('pointerup', {
        pointerId: 1,
        clientX: 130,
        clientY: 130,
        pressure: 1,
      }),
    );
    assert.equal(pad.toData().length, 2);
  });

  it('different pointer id events are ignored', () => {
    const pad = new SignaturePad(canvas);
    canvas.dispatchEvent(
      new PointerEvent('pointerdown', {
        // @ts-expect-error remove pointerId once persistentDeviceId is available
        persistentDeviceId: 1,
        pointerId: 1,
        clientX: 50,
        clientY: 30,
        pressure: 1,
        buttons: 1,
      }),
    );
    canvas.dispatchEvent(
      new PointerEvent('pointerdown', {
        // @ts-expect-error remove pointerId once persistentDeviceId is available
        persistentDeviceId: 2,
        pointerId: 2,
        clientX: 240,
        clientY: 30,
        pressure: 1,
        buttons: 1,
      }),
    );
    window.dispatchEvent(
      new PointerEvent('pointermove', {
        // @ts-expect-error remove pointerId once persistentDeviceId is available
        persistentDeviceId: 2,
        pointerId: 2,
        clientX: 240,
        clientY: 40,
        pressure: 1,
        buttons: 1,
      }),
    );
    window.dispatchEvent(
      new PointerEvent('pointermove', {
        // @ts-expect-error remove pointerId once persistentDeviceId is available
        persistentDeviceId: 2,
        pointerId: 2,
        clientX: 240,
        clientY: 50,
        pressure: 1,
        buttons: 1,
      }),
    );
    window.dispatchEvent(
      new PointerEvent('pointerup', {
        // @ts-expect-error remove pointerId once persistentDeviceId is available
        persistentDeviceId: 2,
        pointerId: 2,
        clientX: 240,
        clientY: 50,
        pressure: 1,
      }),
    );
    window.dispatchEvent(
      new PointerEvent('pointermove', {
        // @ts-expect-error remove pointerId once persistentDeviceId is available
        persistentDeviceId: 1,
        pointerId: 1,
        clientX: 50,
        clientY: 40,
        pressure: 1,
        buttons: 1,
      }),
    );
    window.dispatchEvent(
      new PointerEvent('pointermove', {
        // @ts-expect-error remove pointerId once persistentDeviceId is available
        persistentDeviceId: 1,
        pointerId: 1,
        clientX: 50,
        clientY: 50,
        pressure: 1,
        buttons: 1,
      }),
    );
    window.dispatchEvent(
      new PointerEvent('pointerup', {
        // @ts-expect-error remove pointerId once persistentDeviceId is available
        persistentDeviceId: 1,
        pointerId: 1,
        clientX: 50,
        clientY: 50,
        pressure: 1,
      }),
    );
    assert.deepStrictEqual(
      pad.toData()[0].points.map(({ x, y, pressure }) => ({ x, y, pressure })),
      [
        { x: 50, y: 30, pressure: 1 },
        { x: 50, y: 40, pressure: 1 },
        { x: 50, y: 50, pressure: 1 },
      ],
    );
  });

  it('different pointer id events are respected if sequential', () => {
    const pad = new SignaturePad(canvas);
    canvas.dispatchEvent(
      new PointerEvent('pointerdown', {
        // @ts-expect-error remove pointerId once persistentDeviceId is available
        persistentDeviceId: 1,
        pointerId: 1,
        isPrimary: true,
        clientX: 50,
        clientY: 30,
        pressure: 1,
        buttons: 1,
      }),
    );
    window.dispatchEvent(
      new PointerEvent('pointermove', {
        // @ts-expect-error remove pointerId once persistentDeviceId is available
        persistentDeviceId: 1,
        pointerId: 1,
        isPrimary: true,
        clientX: 50,
        clientY: 30,
        pressure: 1,
        buttons: 0,
      }),
    );

    canvas.dispatchEvent(
      new PointerEvent('pointerdown', {
        // @ts-expect-error remove pointerId once persistentDeviceId is available
        persistentDeviceId: 2,
        pointerId: 2,
        isPrimary: true,
        clientX: 240,
        clientY: 30,
        pressure: 1,
        buttons: 1,
      }),
    );

    window.dispatchEvent(
      new PointerEvent('pointermove', {
        // @ts-expect-error remove pointerId once persistentDeviceId is available
        persistentDeviceId: 2,
        pointerId: 2,
        isPrimary: true,
        clientX: 240,
        clientY: 40,
        pressure: 1,
        buttons: 1,
      }),
    );

    window.dispatchEvent(
      new PointerEvent('pointerup', {
        // @ts-expect-error remove pointerId once persistentDeviceId is available
        persistentDeviceId: 2,
        pointerId: 2,
        isPrimary: true,
        clientX: 240,
        clientY: 50,
        pressure: 1,
      }),
    );
    assert.deepStrictEqual(
      pad.toData()[0].points.map(({ x, y, pressure }) => ({ x, y, pressure })),
      [{ x: 50, y: 30, pressure: 1 }],
    );
    assert.deepStrictEqual(
      pad.toData()[1].points.map(({ x, y, pressure }) => ({ x, y, pressure })),
      [
        { x: 240, y: 30, pressure: 1 },
        { x: 240, y: 40, pressure: 1 },
        { x: 240, y: 50, pressure: 1 },
      ],
    );
  });

  it('call endStroke on pointerup outside canvas', () => {
    const pad = new SignaturePad(canvas);
    const endStroke = mock.fn();
    pad.addEventListener('endStroke', endStroke);
    canvas.dispatchEvent(
      new PointerEvent('pointerdown', {
        pointerId: 1,
        clientX: 50,
        clientY: 30,
        pressure: 1,
        buttons: 1,
      }),
    );
    window.dispatchEvent(
      new PointerEvent('pointermove', {
        pointerId: 1,
        clientX: 240,
        clientY: 30,
        pressure: 1,
        buttons: 1,
      }),
    );
    window.dispatchEvent(
      new PointerEvent('pointerup', {
        pointerId: 1,
        clientX: 150,
        clientY: 120,
        pressure: 1,
      }),
    );
    assert.strictEqual(endStroke.mock.calls.length > 0, true);
  });

  it('call endStroke on pointerup outside canvas when in an external window', () => {
    const externalCanvas = document.createElement('canvas');
    externalCanvas.setAttribute('width', '300');
    externalCanvas.setAttribute('height', '150');

    const externalDocument =
      document.implementation.createHTMLDocument('New Document');

    externalDocument.body.appendChild(externalCanvas);

    const pad = new SignaturePad(externalCanvas);
    const endStroke = mock.fn();
    pad.addEventListener('endStroke', endStroke);

    externalCanvas.dispatchEvent(
      new PointerEvent('pointerdown', {
        pointerId: 1,
        clientX: 50,
        clientY: 30,
        pressure: 1,
        buttons: 1,
      }),
    );
    externalCanvas.dispatchEvent(
      new PointerEvent('pointermove', {
        pointerId: 1,
        clientX: 240,
        clientY: 30,
        pressure: 1,
        buttons: 1,
      }),
    );
    // check that original document is not affected
    window.dispatchEvent(
      new PointerEvent('pointerup', {
        pointerId: 1,
        clientX: 150,
        clientY: 120,
        pressure: 1,
      }),
    );
    assert.strictEqual(endStroke.mock.calls.length, 0);
    // check that external document emits
    externalDocument.dispatchEvent(
      new PointerEvent('pointerup', {
        pointerId: 1,
        clientX: 150,
        clientY: 120,
        pressure: 1,
      }),
    );
    assert.strictEqual(endStroke.mock.calls.length > 0, true);
  });

  it('calls endStroke on pointercancel', () => {
    const pad = new SignaturePad(canvas);
    const endStroke = mock.fn();
    pad.addEventListener('endStroke', endStroke);

    canvas.dispatchEvent(
      new PointerEvent('pointerdown', {
        pointerId: 1,
        clientX: 50,
        clientY: 30,
        pressure: 1,
        buttons: 1,
      }),
    );

    window.dispatchEvent(
      new PointerEvent('pointercancel', {
        pointerId: 1,
        clientX: 60,
        clientY: 40,
        pressure: 0,
        buttons: 0,
      }),
    );

    assert.strictEqual(endStroke.mock.calls.length > 0, true);
    assert.strictEqual(pad['_drawingStroke'], false);
    assert.strictEqual(pad['_strokePointerId'], undefined);
  });

  it('allows a new pointer after off() and on() in the middle of a stroke', () => {
    const pad = new SignaturePad(canvas);
    const beginStroke = mock.fn();
    pad.addEventListener('beginStroke', beginStroke);

    canvas.dispatchEvent(
      new PointerEvent('pointerdown', {
        pointerId: 1,
        clientX: 50,
        clientY: 30,
        pressure: 1,
        buttons: 1,
      }),
    );
    pad.off();
    pad.on();
    assert.strictEqual(pad['_drawingStroke'], false);
    assert.strictEqual(pad['_strokePointerId'], undefined);

    canvas.dispatchEvent(
      new PointerEvent('pointerdown', {
        pointerId: 2,
        clientX: 60,
        clientY: 40,
        pressure: 1,
        buttons: 1,
      }),
    );
    assert.strictEqual(beginStroke.mock.calls.length, 2);
  });

  it('allows a new stroke after pointercancel', () => {
    const pad = new SignaturePad(canvas);
    const beginStroke = mock.fn();
    const endStroke = mock.fn();
    pad.addEventListener('beginStroke', beginStroke);
    pad.addEventListener('endStroke', endStroke);

    // erster Stroke
    canvas.dispatchEvent(
      new PointerEvent('pointerdown', {
        pointerId: 1,
        clientX: 50,
        clientY: 30,
        pressure: 1,
        buttons: 1,
      }),
    );
    window.dispatchEvent(
      new PointerEvent('pointermove', {
        pointerId: 1,
        clientX: 60,
        clientY: 40,
        pressure: 1,
        buttons: 1,
      }),
    );

    window.dispatchEvent(
      new PointerEvent('pointercancel', {
        pointerId: 1,
        clientX: 60,
        clientY: 40,
        pressure: 0,
        buttons: 0,
      }),
    );

    assert.strictEqual(endStroke.mock.calls.length, 1);

    canvas.dispatchEvent(
      new PointerEvent('pointerdown', {
        pointerId: 2,
        clientX: 150,
        clientY: 80,
        pressure: 1,
        buttons: 1,
      }),
    );
    window.dispatchEvent(
      new PointerEvent('pointerup', {
        pointerId: 2,
        clientX: 150,
        clientY: 80,
        pressure: 0,
        buttons: 0,
      }),
    );

    assert.strictEqual(beginStroke.mock.calls.length, 2);
    assert.strictEqual(endStroke.mock.calls.length, 2);
  });

  it('allows a stroke from another pointer after beginStroke was cancelled', () => {
    const pad = new SignaturePad(canvas);
    const beginStroke = mock.fn((event: CustomEvent) => {
      // Ignore touch input, e.g. a palm resting on the screen
      if (event.detail.event.pointerType === 'touch') {
        event.preventDefault();
      }
    });
    pad.addEventListener('beginStroke', beginStroke);

    canvas.dispatchEvent(
      new PointerEvent('pointerdown', {
        pointerId: 7,
        pointerType: 'touch',
        clientX: 50,
        clientY: 30,
        pressure: 1,
        buttons: 1,
      }),
    );
    window.dispatchEvent(
      new PointerEvent('pointerup', {
        pointerId: 7,
        pointerType: 'touch',
        clientX: 50,
        clientY: 30,
        pressure: 0,
        buttons: 0,
      }),
    );

    assert.strictEqual(pad.isEmpty(), true);
    assert.strictEqual(pad['_strokePointerId'], undefined);

    canvas.dispatchEvent(
      new PointerEvent('pointerdown', {
        pointerId: 2,
        pointerType: 'pen',
        clientX: 60,
        clientY: 40,
        pressure: 1,
        buttons: 1,
      }),
    );
    window.dispatchEvent(
      new PointerEvent('pointerup', {
        pointerId: 2,
        pointerType: 'pen',
        clientX: 60,
        clientY: 40,
        pressure: 0,
        buttons: 0,
      }),
    );

    assert.strictEqual(beginStroke.mock.calls.length, 2);
    assert.strictEqual(pad.toData().length, 1);
  });
});

describe('throttled moves.', () => {
  const waitForTimer = () => new Promise((resolve) => setTimeout(resolve, 150));
  let pad: SignaturePad;

  beforeEach(() => {
    pad = new SignaturePad(canvas, { throttle: 100 });
  });

  afterEach(() => {
    pad.off();
  });

  function getPoints() {
    return pad.toData().map(({ points }) => points.map(({ x }) => x));
  }

  function startStroke() {
    canvas.dispatchEvent(
      new PointerEvent('pointerdown', {
        pointerId: 1,
        clientX: 10,
        clientY: 10,
        pressure: 1,
        buttons: 1,
      }),
    );
    window.dispatchEvent(
      new PointerEvent('pointermove', {
        pointerId: 1,
        clientX: 30,
        clientY: 10,
        pressure: 1,
        buttons: 1,
      }),
    );
    window.dispatchEvent(
      new PointerEvent('pointermove', {
        pointerId: 1,
        clientX: 50,
        clientY: 10,
        pressure: 1,
        buttons: 1,
      }),
    );
  }

  it('does not add a waiting move to the next stroke', async () => {
    // The second move waits for the timer
    startStroke();
    window.dispatchEvent(
      new PointerEvent('pointerup', {
        pointerId: 1,
        clientX: 70,
        clientY: 10,
        pressure: 1,
        buttons: 0,
      }),
    );
    canvas.dispatchEvent(
      new PointerEvent('pointerdown', {
        pointerId: 1,
        clientX: 200,
        clientY: 100,
        pressure: 1,
        buttons: 1,
      }),
    );
    await waitForTimer();

    assert.deepStrictEqual(getPoints(), [[10, 30, 70], [200]]);
  });

  it('does not throttle the first move of the next stroke', () => {
    startStroke();
    window.dispatchEvent(
      new PointerEvent('pointerup', {
        pointerId: 1,
        clientX: 70,
        clientY: 10,
        pressure: 1,
        buttons: 0,
      }),
    );
    startStroke();

    assert.deepStrictEqual(getPoints(), [
      [10, 30, 70],
      [10, 30],
    ]);
  });

  it('does not add a waiting move after off()', async () => {
    startStroke();
    pad.off();
    await waitForTimer();

    assert.deepStrictEqual(getPoints(), [[10, 30]]);
  });

  it('does not add a waiting move after clear()', async () => {
    startStroke();
    pad.clear();
    await waitForTimer();

    assert.ok(pad.isEmpty());
    assert.deepStrictEqual(getPoints(), []);
  });

  it('does not add a waiting move to the data of fromData()', async () => {
    startStroke();
    pad.fromData(structuredClone(twoPointLine));
    await waitForTimer();

    assert.deepStrictEqual(getPoints(), [[20, 80]]);
  });
});

describe(`touch events.`, () => {
  let signpad: SignaturePad;

  function createTouchEvents(cancelable: boolean) {
    const touchStartEvent = new TouchEvent('touchstart', {
      cancelable,
      targetTouches: [{} as Touch],
      changedTouches: [{ clientX: 50, clientY: 30, force: 1 } as Touch],
    });
    const touchMoveEvent = new TouchEvent('touchmove', {
      cancelable,
      targetTouches: [{} as Touch],
      changedTouches: [{ clientX: 55, clientY: 35, force: 1 } as Touch],
    });
    const touchEndEvent = new TouchEvent('touchend', {
      cancelable,
      changedTouches: [{ clientX: 55, clientY: 35, force: 1 } as Touch],
    });
    const touchStartSpy = mock.method(touchStartEvent, 'preventDefault');
    const touchMoveSpy = mock.method(touchMoveEvent, 'preventDefault');
    const touchEndSpy = mock.method(touchEndEvent, 'preventDefault');

    return {
      touchStartEvent,
      touchMoveEvent,
      touchEndEvent,
      touchStartSpy,
      touchMoveSpy,
      touchEndSpy,
    };
  }

  beforeEach(() => {
    signpad = new SignaturePad(canvas);
    signpad.off();
    signpad['_handleTouchEvents']();
  });

  it('the event should not be prevented.', () => {
    const {
      touchStartEvent,
      touchMoveEvent,
      touchEndEvent,
      touchStartSpy,
      touchMoveSpy,
      touchEndSpy,
    } = createTouchEvents(false);
    canvas.dispatchEvent(touchStartEvent);
    window.dispatchEvent(touchMoveEvent);
    window.dispatchEvent(touchEndEvent);

    assert.strictEqual(touchStartSpy.mock.calls.length, 0);
    assert.strictEqual(touchMoveSpy.mock.calls.length, 0);
    assert.strictEqual(touchEndSpy.mock.calls.length, 0);
  });

  it('the event should be prevented.', () => {
    const {
      touchStartEvent,
      touchMoveEvent,
      touchEndEvent,
      touchStartSpy,
      touchMoveSpy,
      touchEndSpy,
    } = createTouchEvents(true);
    canvas.dispatchEvent(touchStartEvent);
    window.dispatchEvent(touchMoveEvent);
    window.dispatchEvent(touchEndEvent);

    assert.strictEqual(touchStartSpy.mock.calls.length, 1);
    assert.strictEqual(touchMoveSpy.mock.calls.length, 1);
    assert.strictEqual(touchEndSpy.mock.calls.length, 1);
  });

  it('calls endStroke on touchcancel', () => {
    const endStroke = mock.fn();
    signpad.addEventListener('endStroke', endStroke);

    const touchStartEvent = new TouchEvent('touchstart', {
      cancelable: true,
      targetTouches: [{} as Touch],
      changedTouches: [{ clientX: 50, clientY: 30, force: 1 } as Touch],
    });

    const touchCancelEvent = new TouchEvent('touchcancel', {
      cancelable: true,
      changedTouches: [{ clientX: 60, clientY: 40, force: 0 } as Touch],
    });
    const touchCancelSpy = mock.method(touchCancelEvent, 'preventDefault');

    canvas.dispatchEvent(touchStartEvent);
    window.dispatchEvent(touchCancelEvent);

    assert.strictEqual(endStroke.mock.calls.length > 0, true);
    assert.strictEqual(touchCancelSpy.mock.calls.length, 1);
    assert.strictEqual(signpad['_drawingStroke'], false);
  });

  it('allows a new stroke after touchcancel', () => {
    const beginStroke = mock.fn();
    const endStroke = mock.fn();
    signpad.addEventListener('beginStroke', beginStroke);
    signpad.addEventListener('endStroke', endStroke);

    const firstStart = new TouchEvent('touchstart', {
      cancelable: true,
      targetTouches: [{} as Touch],
      changedTouches: [{ clientX: 50, clientY: 30, force: 1 } as Touch],
    });
    const firstCancel = new TouchEvent('touchcancel', {
      cancelable: true,
      changedTouches: [{ clientX: 55, clientY: 35, force: 0 } as Touch],
    });

    canvas.dispatchEvent(firstStart);
    window.dispatchEvent(firstCancel);

    assert.strictEqual(endStroke.mock.calls.length, 1);

    const secondStart = new TouchEvent('touchstart', {
      cancelable: true,
      targetTouches: [{} as Touch],
      changedTouches: [{ clientX: 100, clientY: 60, force: 1 } as Touch],
    });
    const secondEnd = new TouchEvent('touchend', {
      cancelable: true,
      changedTouches: [{ clientX: 100, clientY: 60, force: 0 } as Touch],
    });

    canvas.dispatchEvent(secondStart);
    window.dispatchEvent(secondEnd);

    assert.strictEqual(beginStroke.mock.calls.length, 2);
    assert.strictEqual(endStroke.mock.calls.length, 2);
  });
});

describe('several touches.', () => {
  let signpad: SignaturePad;
  let endStroke: ReturnType<typeof mock.fn>;

  function dispatchTouch(
    target: EventTarget,
    type: string,
    changedTouches: [identifier: number, clientX: number, clientY: number][],
    targetTouches: number,
  ) {
    const event = new TouchEvent(type, {
      cancelable: true,
      targetTouches: Array(targetTouches).fill({}) as Touch[],
      changedTouches: changedTouches.map(
        ([identifier, clientX, clientY]) =>
          ({ identifier, clientX, clientY, force: 1 }) as Touch,
      ),
    });
    const preventDefault = mock.method(event, 'preventDefault');
    target.dispatchEvent(event);
    return preventDefault.mock.calls.length > 0;
  }

  function getPoints() {
    return signpad
      .toData()
      .map(({ points }) => points.map(({ x, y }) => [x, y]));
  }

  beforeEach(() => {
    signpad = new SignaturePad(canvas, { throttle: 0 });
    signpad.off();
    signpad['_handleTouchEvents']();
    endStroke = mock.fn();
    signpad.addEventListener('endStroke', endStroke);
  });

  ['touchend', 'touchcancel'].forEach((type) => {
    it(`ignores a touch outside of the canvas until its ${type}`, () => {
      dispatchTouch(canvas, 'touchstart', [[1, 50, 30]], 1);
      // The events of the palm bubble from another element to the window
      const prevented = [
        dispatchTouch(window, 'touchmove', [[2, 240, 40]], 1),
        dispatchTouch(window, type, [[2, 240, 50]], 0),
      ];
      assert.deepStrictEqual(prevented, [false, false]);
      assert.strictEqual(endStroke.mock.calls.length, 0);

      dispatchTouch(window, 'touchmove', [[1, 50, 45]], 1);
      dispatchTouch(window, 'touchend', [[1, 50, 60]], 0);
      assert.strictEqual(endStroke.mock.calls.length, 1);
      assert.deepStrictEqual(getPoints(), [
        [
          [50, 30],
          [50, 45],
          [50, 60],
        ],
      ]);
    });
  });

  it('follows the touch of the stroke while another one stays on the canvas', () => {
    dispatchTouch(canvas, 'touchstart', [[1, 50, 30]], 1);
    dispatchTouch(canvas, 'touchstart', [[2, 240, 40]], 2);
    assert.ok(dispatchTouch(window, 'touchmove', [[1, 50, 45]], 2));
    dispatchTouch(window, 'touchend', [[1, 50, 60]], 1);
    assert.strictEqual(endStroke.mock.calls.length, 1);

    dispatchTouch(window, 'touchmove', [[2, 240, 60]], 1);
    dispatchTouch(window, 'touchend', [[2, 240, 80]], 0);
    assert.deepStrictEqual(getPoints(), [
      [
        [50, 30],
        [50, 45],
        [50, 60],
      ],
    ]);
  });

  it('finds the touch of the stroke among several changed touches', () => {
    // 0 is a valid identifier
    dispatchTouch(canvas, 'touchstart', [[0, 50, 30]], 1);
    const palm: [number, number, number] = [2, 240, 40];
    dispatchTouch(window, 'touchmove', [palm, [0, 50, 45]], 1);
    dispatchTouch(window, 'touchend', [palm, [0, 50, 60]], 0);
    assert.strictEqual(endStroke.mock.calls.length, 1);
    assert.deepStrictEqual(getPoints(), [
      [
        [50, 30],
        [50, 45],
        [50, 60],
      ],
    ]);
  });

  it('keeps the touch id only while its stroke is active', () => {
    dispatchTouch(canvas, 'touchstart', [[1, 50, 30]], 1);
    signpad.clear();
    assert.strictEqual(signpad['_strokeTouchId'], 1);
    dispatchTouch(window, 'touchend', [[1, 50, 60]], 0);
    assert.strictEqual(signpad['_strokeTouchId'], undefined);

    dispatchTouch(canvas, 'touchstart', [[1, 50, 30]], 1);
    signpad.off();
    signpad['_handleTouchEvents']();
    assert.strictEqual(signpad['_drawingStroke'], false);
    assert.strictEqual(signpad['_strokeTouchId'], undefined);

    signpad.addEventListener('beginStroke', (event) => event.preventDefault());
    dispatchTouch(canvas, 'touchstart', [[1, 50, 30]], 1);
    assert.strictEqual(signpad['_strokeTouchId'], undefined);
  });
});

describe('Signature events.', () => {
  let signpad: SignaturePad;
  let eventDispatched: Event | undefined;

  const eventHandler: EventListener = (evt: Event): void => {
    eventDispatched = evt;
  };

  beforeEach(() => {
    signpad = new SignaturePad(canvas);

    // to make this test works, canvas must be added to the document body.
    document.body.insertAdjacentElement('afterbegin', canvas);

    eventDispatched = undefined;
  });

  afterEach(() => {
    document.body.removeChild(canvas);
  });

  [
    { eventName: 'beginStroke', dispatchedEventName: ['pointerdown'] },
    { eventName: 'beforeUpdateStroke', dispatchedEventName: ['pointerdown'] },
    { eventName: 'afterUpdateStroke', dispatchedEventName: ['pointerdown'] },
    {
      eventName: 'endStroke',
      dispatchedEventName: ['pointerdown', 'pointerup'],
    },
  ].forEach((param) => {
    describe(`${param.eventName}.`, () => {
      function createPointerEvent(dispatchedEventName: string) {
        return new PointerEvent(dispatchedEventName, {
          pointerId: 1,
          clientX: 50,
          clientY: 30,
          pressure: 1,
          buttons: dispatchedEventName == 'pointerup' ? 0 : 1,
          bubbles: true,
        });
      }

      beforeEach(() => {
        eventDispatched = undefined;
        signpad.addEventListener(param.eventName, eventHandler);
      });

      afterEach(() => {
        signpad.removeEventListener(param.eventName, eventHandler);
      });

      it('no writing to the canvas.', () => {
        assert.strictEqual(eventDispatched, undefined);
      });

      it('writes to the canvas.', () => {
        let pointerEvent;
        for (const dispatchedEventName of param.dispatchedEventName) {
          pointerEvent = createPointerEvent(dispatchedEventName);
          canvas.dispatchEvent(pointerEvent);
        }

        assert.ok(eventDispatched);
        assert.ok(eventDispatched instanceof CustomEvent);

        const event = eventDispatched as CustomEvent;
        assert.strictEqual(event.detail.event, pointerEvent);
      });
    });
  });

  describe(`use document as EventTarget.`, () => {
    beforeEach(() => {
      signpad['_et'] = document;

      signpad.addEventListener('beginStroke', eventHandler);
    });

    afterEach(() => {
      signpad.removeEventListener('beginStroke', eventHandler);
    });

    it('the event should be dispatched.', () => {
      const eventInitObj = {
        pointerId: 1,
        clientX: 50,
        clientY: 30,
        pressure: 1,
        buttons: 1,
      } as PointerEventInit;
      const pointerEvent = new PointerEvent('pointerdown', eventInitObj);
      canvas.dispatchEvent(pointerEvent);

      assert.ok(eventDispatched);
      assert.ok(eventDispatched instanceof CustomEvent);

      const event = eventDispatched as CustomEvent;
      assert.strictEqual(event.detail.event, pointerEvent);
    });
  });

  it(`cancel beginStroke.`, () => {
    const endStroke = mock.fn();
    const cancelEvent = mock.fn((evt: Event): void => {
      evt.preventDefault();
    });

    signpad.addEventListener('beginStroke', cancelEvent);
    signpad.addEventListener('endStroke', endStroke);

    canvas.dispatchEvent(
      new PointerEvent('pointerdown', {
        pointerId: 1,
        clientX: 50,
        clientY: 30,
        pressure: 1,
        buttons: 1,
      }),
    );
    canvas.dispatchEvent(
      new PointerEvent('pointermove', {
        pointerId: 1,
        clientX: 50,
        clientY: 40,
        pressure: 1,
        buttons: 1,
      }),
    );
    window.dispatchEvent(
      new PointerEvent('pointerup', {
        pointerId: 1,
        clientX: 50,
        clientY: 40,
        pressure: 1,
      }),
    );

    assert.strictEqual(cancelEvent.mock.calls.length, 1);
    assert.strictEqual(endStroke.mock.calls.length, 0);
    assert.strictEqual(signpad.isEmpty(), true);

    signpad.removeEventListener('beginStroke', cancelEvent);
    signpad.removeEventListener('endStroke', endStroke);
  });
});

describe('coalescedEvents', () => {
  function pointerEvent(
    type: string,
    clientX: number,
    timeStamp: number,
    init: PointerEventInit = {},
  ): PointerEvent {
    const event = new PointerEvent(type, {
      pointerId: 1,
      clientX,
      clientY: 50,
      pressure: 0.5,
      buttons: type === 'pointerup' ? 0 : 1,
      ...init,
    });
    Object.defineProperty(event, 'timeStamp', { value: timeStamp });
    return event;
  }

  function moveWithSamples(samples: PointerEvent[]): PointerEvent {
    const last = samples[samples.length - 1];
    const move = pointerEvent('pointermove', last.clientX, last.timeStamp);
    // jsdom copies the samples given in the init and drops their timeStamp.
    Object.defineProperty(move, 'getCoalescedEvents', { value: () => samples });
    return move;
  }

  it('is off by default', () => {
    const pad = new SignaturePad(canvas);
    assert.strictEqual(pad.coalescedEvents, false);
    assert.strictEqual(pad.recordPointerDetails, false);
  });

  it('adds a point for each coalesced sample', () => {
    const pad = new SignaturePad(canvas, {
      coalescedEvents: true,
      minDistance: 0,
    });

    canvas.dispatchEvent(pointerEvent('pointerdown', 20, 1000));
    window.dispatchEvent(
      moveWithSamples([
        pointerEvent('pointermove', 30, 1004.25),
        pointerEvent('pointermove', 40, 1008.5),
        pointerEvent('pointermove', 50, 1012.75),
      ]),
    );
    window.dispatchEvent(pointerEvent('pointerup', 55, 1016));

    const points = pad.toData()[0].points;
    assert.deepStrictEqual(
      points.map((point) => point.x),
      [20, 30, 40, 50, 55],
    );
    // Each sample keeps its own time, not the time the move was handled.
    assert.deepStrictEqual(
      points.map((point) => point.time - performance.timeOrigin),
      [1000, 1004.25, 1008.5, 1012.75, 1016],
    );
  });

  it('does not throttle the coalesced samples', () => {
    const pad = new SignaturePad(canvas, {
      coalescedEvents: true,
      throttle: 1000,
      minDistance: 0,
    });

    canvas.dispatchEvent(pointerEvent('pointerdown', 20, 1000));
    window.dispatchEvent(
      moveWithSamples([
        pointerEvent('pointermove', 30, 1004),
        pointerEvent('pointermove', 40, 1008),
      ]),
    );
    window.dispatchEvent(
      moveWithSamples([
        pointerEvent('pointermove', 50, 1012),
        pointerEvent('pointermove', 60, 1016),
      ]),
    );

    assert.deepStrictEqual(
      pad.toData()[0].points.map((point) => point.x),
      [20, 30, 40, 50, 60],
    );
  });

  it('uses the event itself when there are no coalesced samples', () => {
    const pad = new SignaturePad(canvas, {
      coalescedEvents: true,
      minDistance: 0,
    });

    canvas.dispatchEvent(pointerEvent('pointerdown', 20, 1000));
    // Events created by a script have no coalesced samples unless they are
    // given some, and older browsers have no getCoalescedEvents() at all.
    window.dispatchEvent(pointerEvent('pointermove', 30, 1004));

    assert.deepStrictEqual(
      pad.toData()[0].points.map((point) => point.x),
      [20, 30],
    );
  });

  it('ignores the coalesced samples when it is off', () => {
    const pad = new SignaturePad(canvas, { throttle: 0, minDistance: 0 });

    canvas.dispatchEvent(pointerEvent('pointerdown', 20, 1000));
    window.dispatchEvent(
      moveWithSamples([
        pointerEvent('pointermove', 30, 1004),
        pointerEvent('pointermove', 40, 1008),
      ]),
    );

    assert.deepStrictEqual(
      pad.toData()[0].points.map((point) => point.x),
      [20, 40],
    );
  });
});

describe('recordPointerDetails', () => {
  function drawPenStroke(pad: SignaturePad) {
    const init = {
      pointerId: 1,
      pointerType: 'pen',
      clientY: 50,
      pressure: 0.5,
      tiltX: 30,
      tiltY: -15,
      twist: 90,
    };
    canvas.dispatchEvent(
      new PointerEvent('pointerdown', { ...init, clientX: 20, buttons: 1 }),
    );
    window.dispatchEvent(
      new PointerEvent('pointermove', { ...init, clientX: 60, buttons: 1 }),
    );
    window.dispatchEvent(
      new PointerEvent('pointerup', { ...init, clientX: 60 }),
    );
    return pad.toData()[0].points;
  }

  it('records the pointer type, tilt and twist of each point', () => {
    const pad = new SignaturePad(canvas, {
      throttle: 0,
      recordPointerDetails: true,
    });
    const points = drawPenStroke(pad);

    assert.strictEqual(points.length, 2);
    for (const point of points) {
      assert.strictEqual(point.pointerType, 'pen');
      assert.strictEqual(point.tiltX, 30);
      assert.strictEqual(point.tiltY, -15);
      assert.strictEqual(point.twist, 90);
      assert.strictEqual(point.pressure, 0.5);
    }
  });

  it('keeps the points unchanged when it is off', () => {
    const pad = new SignaturePad(canvas, { throttle: 0 });
    const points = drawPenStroke(pad);

    for (const point of points) {
      assert.deepStrictEqual(Object.keys(point).sort(), [
        'pressure',
        'time',
        'x',
        'y',
      ]);
    }
  });

  it('keeps the details through fromData() and toData()', () => {
    const pad = new SignaturePad(canvas, {
      throttle: 0,
      recordPointerDetails: true,
    });
    drawPenStroke(pad);
    const data = structuredClone(pad.toData());

    const copy = new SignaturePad(document.createElement('canvas'));
    copy.fromData(data);

    assert.deepStrictEqual(copy.toData(), data);
  });
});
