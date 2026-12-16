import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { downloadBMP, showNotification } from "../helpers.js";

vi.mock("../helpers.js", () => ({
  downloadBMP: vi.fn(() => "0.01"),
  showNotification: vi.fn(),
  escapeHtml: (value) => value,
}));

let elements, ctx, source;

beforeEach(async () => {
  vi.resetModules();
  vi.clearAllMocks();
  elements = {};
  ctx = {
    clearRect: vi.fn(),
    fillRect: vi.fn(),
    drawImage: vi.fn(),
    putImageData: vi.fn(),
    getImageData: vi.fn(() => new ImageData(new Uint8ClampedArray(4), 1, 1)),
  };
  vi.stubGlobal("document", {
    addEventListener() {},
    querySelectorAll: () => [],
    getElementById(id) {
      if (id === "compressionHelp") return null;
      return (elements[id] = {
        style: {},
        getContext: () => ctx,
        addEventListener(event, handler) {
          this[event] = handler;
        },
      });
    },
  });
  vi.stubGlobal("ImageData", class {
    constructor(data, width, height) {
      Object.assign(this, { data, width, height });
    }
  });
  vi.stubGlobal("FileReader", class {
    readAsDataURL() {
      this.onload({ target: { result: "data:image/png," } });
    }
  });
  vi.stubGlobal("Image", class {
    width = 10000;
    height = 1;
    set src(value) {
      source = this;
      this.onload();
    }
  });
  await import("../script.js");
  elements.compressionLevel.value = "24";
  elements.fileInput.change({
    target: { files: [{ name: "test.png", type: "image/png", size: 100 }] },
  });
  elements.cropXteink.checked = false;
  vi.clearAllMocks();
});

afterEach(() => vi.unstubAllGlobals());

function resize(mode, width, height) {
  elements.cropFit.checked = mode === "cropFit";
  elements.cropCustom.checked = mode === "cropCustom";
  elements.customWidth.valueAsNumber = width;
  elements.customHeight.valueAsNumber = height;
  elements[mode].change();
}

it("shows and paints the background only in Fit", () => {
  elements.backgroundColor.value = "#123456";
  resize("cropFit", 10, 10);
  expect(elements.fitOptions.style.display).toBe("block");
  expect(ctx.fillStyle).toBe("rgb(18, 52, 86)");
  resize("cropCustom", 10, 10);
  expect(elements.fitOptions.style.display).toBe("none");
  expect(elements.customCropInputs.style.display).toBe("flex");
  elements.convertBtn.click();
  expect(ctx.fillRect).toHaveBeenCalledTimes(1);
  expect(downloadBMP).toHaveBeenCalledOnce();
});

it.each(["cropCustom", "cropFit"])("rejects invalid sizes before allocating in %s", (mode) => {
  for (const invalid of [NaN, 0, -1, 1.5, 10001]) {
    for (const [width, height] of [[invalid, 10], [10, invalid]]) {
      resize(mode, width, height);
      elements.convertBtn.click();
      expect(elements.convertBtn.disabled).toBe(false);
      expect(showNotification.mock.lastCall[1]).toBe("error");
      expect(elements.canvas.width).toBe(480);
      expect(elements.canvas.height).toBe(800);
    }
  }
  expect(ctx.getImageData).not.toHaveBeenCalled();
  expect(downloadBMP).not.toHaveBeenCalled();
});

it.each([
  [10000, 1, 1, 10000, [0, 4999, 1, 1]],
  [1, 10000, 10000, 1, [4999, 0, 1, 1]],
])("keeps a %i × %i image visible in both outputs", (w, h, width, height, placement) => {
  source.width = w;
  source.height = h;
  resize("cropFit", width, height);
  elements.convertBtn.click();
  expect(ctx.drawImage).toHaveBeenCalledTimes(2);
  expect(ctx.drawImage.mock.calls[0].slice(-4)).toEqual(placement);
  expect(ctx.drawImage.mock.calls[1]).toEqual(ctx.drawImage.mock.calls[0]);
  expect(downloadBMP).toHaveBeenCalledOnce();
});
