import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, it, expect, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import postcss from "postcss";
import { renderToStaticMarkup } from "react-dom/server";
import { DropFace, dropBox } from "@/components/tool/DropFace";
import { Uploader } from "@/components/tool/Uploader";
import { ArtSprite } from "@/components/site/art/ArtSprite";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/**
 * Guards for the redesigned home page and KB resizer:
 * - their drawings are server-rendered and must stay out of the browser bundle;
 * - their stylesheets stay loaded after a client-side navigation, so they must
 *   not be able to change any other page.
 */
const ROOT = path.resolve(__dirname, "..");
const ART_DIR = path.join(ROOT, "components/site/art");
const CSS_DIR = path.join(ROOT, "app/refined");

function sourceFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(full);
    return /\.tsx?$/.test(entry.name) ? [full] : [];
  });
}

const artSource = sourceFiles(ART_DIR).map((file) => fs.readFileSync(file, "utf8"));
const styles = fs
  .readdirSync(CSS_DIR)
  .map((name) => ({ name, css: fs.readFileSync(path.join(CSS_DIR, name), "utf8") }));

describe("refined drawings", () => {
  it("are never imported by a client component", () => {
    const offenders = ["app", "components"]
      .flatMap((dir) => sourceFiles(path.join(ROOT, dir)))
      .filter((file) => {
        const source = fs.readFileSync(file, "utf8");
        return /^\s*["']use client["']/m.test(source) && /from\s+["'][^"']*\/art\//.test(source);
      });
    expect(offenders).toEqual([]);
    expect(artSource.filter((source) => /^\s*["']use client["']/m.test(source))).toEqual([]);
  });

  it("never load a photo through an SVG <image>, which cannot wait for the visitor to scroll", () => {
    expect(artSource.filter((source) => /<image[\s>]/.test(source.replace(/\/\*[\s\S]*?\*\//g, "")))).toEqual([]);
  });

  it("only reference symbols the sprite defines, and each id once", () => {
    const sprite = renderToStaticMarkup(<ArtSprite />);
    const ids = [...sprite.matchAll(/\sid=["']([^"']+)["']/g)].map((match) => match[1]);
    const used = artSource.flatMap((source) =>
      [...source.matchAll(/(?:href=["']#|url\(#)([\w-]+)/g)].map((match) => match[1])
    );
    expect(ids.length).toBeGreaterThan(0);
    expect(new Set(ids).size).toBe(ids.length);
    expect(used.length).toBeGreaterThan(0);
    expect(used.filter((id) => !ids.includes(id))).toEqual([]);
  });

  it("carry no text or title that a search engine could read as page content", () => {
    expect(artSource.filter((source) => /<(text|title|desc)\b/.test(source))).toEqual([]);
  });
});

describe.each(styles)("app/refined/$name", ({ name, css }) => {
  const root = postcss.parse(css);

  it("only styles rf- classes", () => {
    const leaks: string[] = [];
    root.walkRules((rule) => {
      const parent = rule.parent;
      if (parent?.type === "atrule" && (parent as postcss.AtRule).name === "keyframes") return;
      if (!/\.rf\b/.test(rule.selector)) leaks.push(rule.selector);
      for (const [, name] of rule.selector.matchAll(/\.([a-zA-Z][\w-]*)/g)) {
        if (name !== "rf" && name !== "dark" && !name.startsWith("rf-")) leaks.push(rule.selector);
      }
    });
    expect(leaks).toEqual([]);
  });

  it("keeps a page's own rules inside that page's wrapper", () => {
    const wrapper = { "home.css": ".rf-home", "resizer.css": ".rf-resizer" }[name];
    if (!wrapper) return;
    const outside: string[] = [];
    root.walkRules((rule) => {
      outside.push(...rule.selectors.filter((selector) => !selector.startsWith(wrapper)));
    });
    expect(outside).toEqual([]);
  });

  it("stays quick to work out on low-end phones: no :has() and no widths in characters", () => {
    // :has() makes the browser look through the page again and again; a ch width makes it load the font first.
    for (const { name, css } of styles) {
      postcss.parse(css).walkRules((rule) => expect(rule.selector, name).not.toContain(":has("));
      postcss.parse(css).walkDecls((decl) => expect(decl.value, `${name}: ${decl.prop}`).not.toMatch(/\d(ch|ex)\b/));
    }
  });

  it("sizes text in rem and breakpoints in em", () => {
    const offenders: string[] = [];
    root.walkDecls("font-size", (decl) => {
      if (/^[\d.]+px$/.test(decl.value)) offenders.push(decl.toString());
    });
    root.walkAtRules("media", (rule) => {
      if (/\dpx/.test(rule.params)) offenders.push(rule.params);
    });
    expect(offenders).toEqual([]);
  });
});

describe("Uploader looks", () => {
  const props = { onFile: () => {}, allowCamera: true };

  it("keeps the same words, roles and file input in every look", () => {
    const strip = (html: string) =>
      html.replace(/<svg.*?<\/svg>/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    const standard = renderToStaticMarkup(<Uploader {...props} />);
    for (const variant of ["hero", "solo"] as const) {
      const refined = renderToStaticMarkup(<Uploader {...props} variant={variant} />);
      expect(strip(refined)).toBe(strip(standard));
      expect(refined).toContain('<div role="button" tabindex="0"');
      expect(refined.match(/<input[^>]*>/)?.[0]).toBe(standard.match(/<input[^>]*>/)?.[0]);
    }
  });

  it("stands on its own unless a page puts it on a larger card", () => {
    expect(renderToStaticMarkup(<Uploader {...props} />)).toContain("rf-drop-card");
    expect(renderToStaticMarkup(<Uploader {...props} variant="solo" />)).not.toContain("rf-drop-card");
  });

  it("steps back once files are in and the box only adds more", () => {
    // Merge PDF kept a large navy box above its own Merge button (28 Dec 2026).
    expect(dropBox({ quiet: true })).not.toContain("rf-");
    const quiet = renderToStaticMarkup(<DropFace quiet title="Add pages" hint="JPG" note="Local" />);
    const loud = renderToStaticMarkup(<DropFace title="Add pages" hint="JPG" note="Local" />);
    expect(quiet).not.toContain("rf-btn-gold");
    expect(quiet.replace(/<[^>]+>/g, " ").split(/\s+/)).toEqual(loud.replace(/<[^>]+>/g, " ").split(/\s+/));
    for (const tool of ["PdfMergeTool", "PdfToJpgTool", "DocumentScannerTool"]) {
      expect(fs.readFileSync(path.join(ROOT, `components/tools/${tool}.tsx`), "utf8"), tool).toMatch(/quiet: \w+\.length > 0/);
    }
  });

  it("is the same box in every tool that draws its own", () => {
    // Boxes for a second file, inside a task already begun, stay light on purpose.
    const light = ["DocumentScannerTool", "ExamPackageTool", "PhotoSignatureMergeTool", "SignaturePad"];
    const offenders = sourceFiles(path.join(ROOT, "components/tools"))
      .filter((file) => !light.includes(path.basename(file, ".tsx")))
      .filter((file) => {
        const source = fs.readFileSync(file, "utf8");
        return /border-dashed/.test(source) && /type="file"/.test(source) && !/dropBox\(/.test(source);
      })
      .map((file) => path.basename(file));
    expect(offenders).toEqual([]);
  });

  describe("in the browser", () => {
    let unmount = () => {};
    afterEach(() => unmount());

    function mount(ui: React.ReactElement) {
      const host = document.body.appendChild(document.createElement("div"));
      const root = createRoot(host);
      act(() => root.render(ui));
      unmount = () => {
        act(() => root.unmount());
        host.remove();
      };
      return { host, zone: host.querySelector<HTMLElement>('[role="button"]')! };
    }

    /** jsdom has no DataTransfer, so the dropped files are set by hand. */
    function drag(target: HTMLElement, type: string, files: File[] = []) {
      const event = new Event(type, { bubbles: true, cancelable: true });
      Object.defineProperty(event, "dataTransfer", { value: { files } });
      act(() => void target.dispatchEvent(event));
    }

    it("shows a drag over the box and takes the dropped photo", () => {
      const onFile = vi.fn();
      const { zone } = mount(<Uploader variant="hero" onFile={onFile} />);
      const photo = new File(["x"], "me.jpg", { type: "image/jpeg" });
      drag(zone, "dragover");
      expect(zone.className).toContain("rf-is-over");
      drag(zone, "drop", [photo]);
      expect(zone.className).not.toContain("rf-is-over");
      expect(onFile).toHaveBeenCalledWith(photo);
    });

    const looks = [undefined, "hero", "solo"] as const;
    const pdf = new File(["x"], "form.pdf", { type: "application/pdf" });
    const text = new File(["x"], "notes.txt", { type: "text/plain" });
    const photo = new File(["x"], "me.jpg", { type: "image/jpeg" });
    /** Some phones send HEIC with no type at all. */
    const heic = new File(["x"], "IMG_1.HEIC", { type: "" });
    const alertIn = (host: HTMLElement) => host.querySelector('[role="alert"]');

    it.each(looks)("says so when the chosen file isn't an image, until one is (%s look)", (variant) => {
      const onFile = vi.fn();
      const { zone, host } = mount(<Uploader variant={variant} onFile={onFile} />);
      expect(alertIn(host)).toBeNull();
      drag(zone, "drop", [pdf]);
      expect(alertIn(host)?.textContent).toContain("choose a JPG, PNG, WebP or HEIC");
      expect(zone.contains(alertIn(host))).toBe(false);
      expect(onFile).not.toHaveBeenCalled();
      drag(zone, "drop", [heic]);
      expect(alertIn(host)).toBeNull();
      expect(onFile).toHaveBeenCalledExactlyOnceWith(heic);
    });

    it("says so for a file chosen in the picker too, and keeps the message when the picker is closed", () => {
      const { host } = mount(<Uploader onFile={() => {}} />);
      const input = host.querySelector("input")!;
      const choose = (files: File[]) => {
        Object.defineProperty(input, "files", { value: files, configurable: true });
        act(() => void input.dispatchEvent(new Event("change", { bubbles: true })));
      };
      choose([]);
      expect(alertIn(host)).toBeNull();
      choose([text]);
      expect(alertIn(host)).not.toBeNull();
      choose([]);
      expect(alertIn(host)).not.toBeNull();
    });

    it("stays quiet when several files are chosen and at least one is an image", () => {
      const onFile = vi.fn();
      const onFiles = vi.fn();
      const { zone, host } = mount(<Uploader onFile={onFile} onFiles={onFiles} />);
      drag(zone, "drop", [pdf, text]);
      expect(alertIn(host)).not.toBeNull();
      drag(zone, "drop", [pdf, photo]);
      expect(alertIn(host)).toBeNull();
      expect(onFile).toHaveBeenCalledExactlyOnceWith(photo);
      drag(zone, "drop", [photo, text, heic]);
      expect(alertIn(host)).toBeNull();
      expect(onFiles).toHaveBeenCalledExactlyOnceWith([photo, heic]);
    });

    it("brings the message onto the screen, once", () => {
      const scroll = vi.fn();
      Element.prototype.scrollIntoView = scroll;
      try {
        const { zone } = mount(<Uploader onFile={() => {}} />);
        drag(zone, "drop", [pdf]);
        drag(zone, "dragover");
        drag(zone, "dragleave");
        expect(scroll).toHaveBeenCalledExactlyOnceWith({ block: "nearest" });
      } finally {
        Reflect.deleteProperty(Element.prototype, "scrollIntoView");
      }
    });

    it("says nothing when text or a link is dropped", () => {
      const { zone, host } = mount(<Uploader onFile={() => {}} />);
      drag(zone, "drop");
      expect(alertIn(host)).toBeNull();
    });

    it("ignores a drop while disabled", () => {
      const onFile = vi.fn();
      const { zone, host } = mount(<Uploader variant="solo" onFile={onFile} allowCamera disabled />);
      drag(zone, "dragover");
      drag(zone, "drop", [new File(["x"], "me.jpg", { type: "image/jpeg" })]);
      expect(zone.className).toContain("rf-is-off");
      expect(zone.className).not.toContain("rf-is-over");
      expect(onFile).not.toHaveBeenCalled();
      expect(host.querySelector("button")!.disabled).toBe(true);
    });
  });
});
