/**
 * JSDOM Environment Bootstrap for React 19 Mounted Component Verification (R1.2.2 §49).
 * Must be imported BEFORE `react-dom/client` so React's internal `canUseDOM` check
 * and `ChangeEventPlugin` controlled `<input>` event delegation initialize in DOM mode.
 */

import { JSDOM } from "jsdom";

export const jsdomInstance = new JSDOM(
  "<!doctype html><html><body></body></html>",
  {
    url: "http://localhost:3000/",
    pretendToBeVisual: true,
  }
);

const g = globalThis as unknown as Record<string, unknown>;
g.window = jsdomInstance.window;
g.document = jsdomInstance.window.document;
Object.defineProperty(globalThis, "navigator", {
  value: jsdomInstance.window.navigator,
  configurable: true,
});
g.HTMLElement = jsdomInstance.window.HTMLElement;
g.HTMLButtonElement = jsdomInstance.window.HTMLButtonElement;
g.HTMLInputElement = jsdomInstance.window.HTMLInputElement;
g.HTMLTextAreaElement = jsdomInstance.window.HTMLTextAreaElement;
g.SVGElement = jsdomInstance.window.SVGElement;
g.Element = jsdomInstance.window.Element;
g.Node = jsdomInstance.window.Node;
g.Event = jsdomInstance.window.Event;
g.InputEvent = jsdomInstance.window.InputEvent;
g.MouseEvent = jsdomInstance.window.MouseEvent;
g.KeyboardEvent = jsdomInstance.window.KeyboardEvent;
g.CustomEvent = jsdomInstance.window.CustomEvent;
g.MutationObserver = jsdomInstance.window.MutationObserver;
g.localStorage = jsdomInstance.window.localStorage;
g.sessionStorage = jsdomInstance.window.sessionStorage;
g.getComputedStyle = jsdomInstance.window.getComputedStyle.bind(
  jsdomInstance.window
);
g.requestAnimationFrame = (cb: FrameRequestCallback) =>
  setTimeout(() => cb(Date.now()), 0) as unknown as number;
g.cancelAnimationFrame = (id: number) => clearTimeout(id);
g.IS_REACT_ACT_ENVIRONMENT = true;

if (!jsdomInstance.window.HTMLElement.prototype.scrollIntoView) {
  jsdomInstance.window.HTMLElement.prototype.scrollIntoView = () => {};
}
