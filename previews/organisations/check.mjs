import { JSDOM, VirtualConsole } from "jsdom";
import { readFile } from "node:fs/promises";
const failures = [];
const vc = new VirtualConsole();
vc.on("jsdomError", (e) => failures.push(e.message));
vc.on("error", (e) => failures.push(String(e)));
const dom = new JSDOM(
  await readFile(
    "previews/organisations/dist/organisation-preview.html",
    "utf8",
  ),
  {
    runScripts: "dangerously",
    pretendToBeVisual: true,
    virtualConsole: vc,
    beforeParse(w) {
      w.URL.createObjectURL = () => "blob:preview-test";
      w.URL.revokeObjectURL = () => {};
      w.ResizeObserver = class {
        observe() {}
        unobserve() {}
        disconnect() {}
      };
      w.matchMedia = () => ({
        matches: false,
        addEventListener() {},
        removeEventListener() {},
      });
      w.HTMLElement.prototype.scrollIntoView = () => {};
      w.HTMLElement.prototype.hasPointerCapture = () => false;
      w.HTMLElement.prototype.releasePointerCapture = () => {};
    },
  },
);
const wait = () => new Promise((r) => setTimeout(r, 100));
await wait();
const doc = dom.window.document;
if (!doc.body.textContent.includes("Karthick Studio"))
  throw Error("Initial component render missing");
[...doc.querySelectorAll("button")]
  .find((b) => b.textContent.trim() === "Manage organisation")
  .click();
await wait();
if (!doc.querySelector('input[type="file"]'))
  throw Error("Actual organisation settings did not render");
const name = doc.querySelector("#team-name");
name.value = "Preview renamed";
name.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
await wait();
doc
  .querySelector("#team-name")
  .closest("form")
  .dispatchEvent(
    new dom.window.Event("submit", { bubbles: true, cancelable: true }),
  );
await wait();
if (!doc.body.textContent.includes("Preview renamed"))
  throw Error("Rename did not refresh rendered state");
const picker = doc.querySelector('input[type="file"]');
Object.defineProperty(picker, "files", {
  value: [new dom.window.File(["sample"], "logo.png", { type: "image/png" })],
  configurable: true,
});
picker.dispatchEvent(new dom.window.Event("change", { bubbles: true }));
await wait();
const saveLogo = [...doc.querySelectorAll("button")].find(
  (b) => b.textContent.trim() === "Save logo",
);
if (!saveLogo) throw Error("Selected image did not enable save");
saveLogo.click();
await wait();
await wait();
if (
  ![...doc.querySelectorAll("button")].some(
    (b) => b.textContent.trim() === "Remove logo",
  )
)
  throw Error("Upload did not update component state");
if (failures.length) throw Error(failures.join("\n"));
console.log(
  "PASS: actual Vue components render, settings opens, rename updates state, and media selection uploads to the preview fixture.",
);
dom.window.close();
