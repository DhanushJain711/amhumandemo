"use strict";
var AmHumanSDK = (() => {
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
    }
    return to;
  };
  var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

  // src/verify-global.ts
  var verify_global_exports = {};
  __export(verify_global_exports, {
    default: () => verify,
    verify: () => verify,
    version: () => version
  });

  // src/constants.ts
  var AMHUMAN_EVENTS = {
    INITIATED: "amhuman:initiated",
    READY: "amhuman:ready",
    VERIFIED: "amhuman:verified",
    DENIED: "amhuman:denied",
    EXPIRED: "amhuman:expired",
    ERROR: "amhuman:error",
    RESIZE: "amhuman:resize"
  };
  var DEFAULT_WIDGET_ORIGIN = "https://amhuman.org";

  // src/create-iframe.ts
  function createVerifyIframe(container, options) {
    const widgetOrigin2 = options.widgetOrigin || DEFAULT_WIDGET_ORIGIN;
    const isV2 = !options.requestId && !!options.clientKey;
    if (!isV2 && !options.requestId) {
      throw new Error("AmHuman: either requestId (V1) or clientKey (V2) is required");
    }
    let iframeSrc;
    if (isV2) {
      iframeSrc = widgetOrigin2 + "/widget/verify?clientKey=" + encodeURIComponent(options.clientKey);
      if (options.handle) {
        iframeSrc += "&handle=" + encodeURIComponent(options.handle);
      }
      if (options.purpose) {
        iframeSrc += "&purpose=" + encodeURIComponent(options.purpose);
      }
    } else {
      iframeSrc = widgetOrigin2 + "/widget/verify/" + encodeURIComponent(options.requestId);
    }
    const iframe = document.createElement("iframe");
    iframe.src = iframeSrc;
    iframe.style.width = "100%";
    iframe.style.minHeight = "400px";
    iframe.style.border = "none";
    iframe.style.borderRadius = "12px";
    iframe.style.colorScheme = "light";
    iframe.setAttribute("allow", "camera; microphone");
    iframe.setAttribute(
      "sandbox",
      "allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox"
    );
    iframe.setAttribute("title", "AmHuman Verification");
    container.innerHTML = "";
    container.appendChild(iframe);
    let activeRequestId = options.requestId || null;
    function handleMessage(event) {
      if (event.origin !== widgetOrigin2) return;
      const data = event.data;
      if (!data || typeof data.type !== "string") return;
      if (!data.type.startsWith("amhuman:")) return;
      if (data.type === AMHUMAN_EVENTS.INITIATED) {
        activeRequestId = data.requestId || null;
        if (options.onInitiated) options.onInitiated(data);
        return;
      }
      if (activeRequestId && data.requestId !== activeRequestId) return;
      switch (data.type) {
        case AMHUMAN_EVENTS.VERIFIED:
          if (options.onVerified) options.onVerified(data);
          break;
        case AMHUMAN_EVENTS.DENIED:
          if (options.onDenied) options.onDenied(data);
          break;
        case AMHUMAN_EVENTS.EXPIRED:
          if (options.onExpired) options.onExpired(data);
          break;
        case AMHUMAN_EVENTS.ERROR:
          if (options.onError) options.onError(data);
          break;
        case AMHUMAN_EVENTS.READY:
          if (options.onReady) options.onReady(data);
          break;
        case AMHUMAN_EVENTS.RESIZE:
          if (typeof data.height === "number" && data.height > 0) {
            iframe.style.height = data.height + "px";
            iframe.style.minHeight = "0";
            if (options.onResize) options.onResize(data.height);
          }
          break;
      }
    }
    window.addEventListener("message", handleMessage);
    return {
      destroy() {
        window.removeEventListener("message", handleMessage);
        container.innerHTML = "";
      },
      getIframe() {
        return iframe;
      },
      getRequestId() {
        return activeRequestId;
      }
    };
  }

  // src/verify-global.ts
  var widgetOrigin = "";
  function detectOrigin() {
    const scripts = document.getElementsByTagName("script");
    for (let i = scripts.length - 1; i >= 0; i--) {
      const src = scripts[i]?.src || "";
      if (src.indexOf("verify.js") !== -1) {
        try {
          const url = new URL(src);
          widgetOrigin = url.origin;
          return;
        } catch {
        }
      }
    }
    widgetOrigin = window.location.origin;
  }
  function verify(options) {
    if (!options) throw new Error("AmHuman: options object is required");
    if (!options.container) throw new Error("AmHuman: container is required");
    let container;
    if (typeof options.container === "string") {
      container = document.querySelector(options.container);
    } else {
      container = options.container;
    }
    if (!container) {
      throw new Error("AmHuman: container element not found: " + options.container);
    }
    return createVerifyIframe(container, {
      ...options,
      widgetOrigin: options.widgetOrigin || widgetOrigin
    });
  }
  detectOrigin();
  var version = "2.0.0";
  return __toCommonJS(verify_global_exports);
})();
if(typeof window!=="undefined"){window.AmHuman=AmHumanSDK;}
