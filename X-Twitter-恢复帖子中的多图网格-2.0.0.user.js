// ==UserScript==
// @name         X/Twitter - 恢复帖子中的多图网格
// @namespace    local.x-media-grid
// @version      2.0.0
// @description  恢复老版多图网格（2图并排 / 3图左大右二 / 4图2x2）。新版 X 已删除 rweb_media_carousel_enabled 开关，改为直接把轮播图 DOM 重构成老网格；超过4图时只显示经典2x2，第四格叠 +N，不撑高帖子。桌面与移动端通用。
// @match        https://x.com/*
// @match        https://twitter.com/*
// @run-at       document-start
// @grant        none
// ==/UserScript==

(() => {
    "use strict";

    /* ============================================================
     * 为什么 1.0.0 失效（2026-12 实测结论）
     * ------------------------------------------------------------
     * 1.0.0 靠改 __INITIAL_STATE__.featureSwitch...rweb_media_carousel_enabled
     * 来关轮播。但新版 X：
     *   - __INITIAL_STATE__ 已改名为 __INITIAL_DATA__，
     *     结构变成 featureSwitchPayload.features（扁平 true/false）；
     *   - rweb_media_carousel_enabled 这个字符串在当前全部 JS bundle
     *     里已经搜不到（49 个 chunk 实测 0 命中），开关被彻底删除，
     *     轮播是唯一渲染路径，改任何 flag 都没用。
     * 所以 2.0.0 不再碰 flag，直接把轮播 DOM 重构成老网格：
     *   轮播滚动容器 [data-scroll-fade] -> CSS grid
     *   每张 slide -> 网格 tile（保留原 <a href=".../photo/N"> 与 ALT 按钮，
     *   所以点开大图、ALT、视频播放等原有交互都不变）
     *
     * 超过 4 图（新版上限 20 张）怎么办：
     *   老网格只为 <=4 设计，20 张全平铺会把帖子撑成几屏高、非常丑。
     *   2.0.0 的做法：只显示经典 2x2（前 4 张），第 4 格叠 "+N"
     *   （如 7 图显示 +3、20 图显示 +16），点第 4 格进入第 4 张大图，
     *   在大图里可以继续翻到第 5 张之后。帖子高度永远和老版 4 图一致。
     * ============================================================ */

    const STYLE_ID = "xmg-style";
    const GRID_CLASS = "xmg-grid";
    const ROOT_CLASS = "xmg-root";
    const WRAP_CLASS = "xmg-wrap";
    const ABS_CLASS = "xmg-abs";
    const BLEED_CLASS = "xmg-bleed";
    const ARROW_CLASS = "xmg-arrow";
    const OVERFLOW_CLASS = "xmg-overflow";
    const MORE_CLASS = "xmg-more";

    const CSS = `
/* ---- 轮播容器 -> 老网格 ---- */
.${GRID_CLASS} {
  display: grid !important;
  overflow: hidden !important;
  overflow-x: hidden !important;
  overflow-y: hidden !important;
  scroll-snap-type: none !important;
  gap: 2px !important;
  padding: 0 !important;
  margin: 0 !important;
  border-radius: 16px !important;
  background: #ffffff !important;
  height: auto !important;
  width: 100% !important;
  max-width: 100% !important;
  box-sizing: border-box !important;
}
html[data-theme="dark"] .${GRID_CLASS} { background: #000000 !important; }
html[data-theme="light"] .${GRID_CLASS} { background: #ffffff !important; }

.${GRID_CLASS}[data-xmg-layout="2"] {
  grid-template-columns: 1fr 1fr !important;
  grid-template-rows: 1fr !important;
  aspect-ratio: 7 / 4 !important;
}
.${GRID_CLASS}[data-xmg-layout="3"] {
  grid-template-columns: 1fr 1fr !important;
  grid-template-rows: 1fr 1fr !important;
  aspect-ratio: 7 / 4 !important;
}
.${GRID_CLASS}[data-xmg-layout="3"] > :nth-child(1) {
  grid-row: 1 / 3 !important;
  grid-column: 1 !important;
}
.${GRID_CLASS}[data-xmg-layout="3"] > :nth-child(2) {
  grid-row: 1 !important;
  grid-column: 2 !important;
}
.${GRID_CLASS}[data-xmg-layout="3"] > :nth-child(3) {
  grid-row: 2 !important;
  grid-column: 2 !important;
}
.${GRID_CLASS}[data-xmg-layout="4"] {
  grid-template-columns: 1fr 1fr !important;
  grid-template-rows: 1fr 1fr !important;
  aspect-ratio: 2 / 1 !important;
}

/* ---- 每张 slide -> tile ---- */
.${GRID_CLASS} > * {
  width: auto !important;
  height: auto !important;
  min-width: 0 !important;
  min-height: 0 !important;
  aspect-ratio: auto !important;
  border: none !important;
  border-radius: 0 !important;
  overflow: hidden !important;
  position: relative !important;
  flex: none !important;
  scroll-snap-align: none !important;
  transform: none !important;
  margin: 0 !important;
  padding: 0 !important;
}
.${GRID_CLASS} > * img,
.${GRID_CLASS} > * video {
  width: 100% !important;
  height: 100% !important;
  object-fit: cover !important;
  display: block !important;
}

/* ---- 拆掉轮播的高度/出血/箭头结构 ---- */
.${WRAP_CLASS} {
  padding-bottom: 0 !important;
  height: auto !important;
}
.${ABS_CLASS} {
  position: relative !important;
  inset: auto !important;
  height: auto !important;
}
.${ROOT_CLASS} {
  height: auto !important;
}
.${ROOT_CLASS} > .${BLEED_CLASS} {
  margin: 0 !important;
  height: auto !important;
}
.${ROOT_CLASS} > .${ARROW_CLASS} {
  display: none !important;
}

/* ---- 超过 4 图：隐藏第 5 张之后，第四格叠 +N ---- */
.${GRID_CLASS} > .${OVERFLOW_CLASS} {
  display: none !important;
}
.${MORE_CLASS} {
  position: absolute !important;
  inset: 0 !important;
  display: flex !important;
  align-items: center !important;
  justify-content: center !important;
  background: rgba(0, 0, 0, 0.5) !important;
  color: #ffffff !important;
  font-family: Chirp, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif !important;
  font-weight: 700 !important;
  font-size: clamp(20px, 5vw, 32px) !important;
  line-height: 1 !important;
  pointer-events: none !important;
  z-index: 5 !important;
}
`;

    function injectStyle() {
        if (document.getElementById(STYLE_ID)) return;
        const style = document.createElement("style");
        style.id = STYLE_ID;
        style.textContent = CSS;
        (document.head || document.documentElement).appendChild(style);
    }

    function isMediaSlide(el) {
        if (!el || el.nodeType !== 1) return false;
        return !!el.querySelector('img, video, a[href*="/photo/"], a[href*="/video/"]');
    }

    function processContainer(container) {
        if (!container || !container.isConnected) return;

        const slides = [...container.children].filter(isMediaSlide);
        const n = slides.length;
        if (n < 2) return;

        const layout = n >= 4 ? "4" : String(n);
        const already =
            container.classList.contains(GRID_CLASS) &&
            container.dataset.xmgTotal === String(n) &&
            container.dataset.xmgLayout === layout;
        if (already) return;

        // 找到轮播根与高度包装层（新版结构：
        // .group/slides > .bleed > [data-scroll-fade]，外层有 padding-bottom 定高）
        const root =
            container.closest('[class*="group/slides"]') ||
            container.parentElement?.parentElement ||
            container.parentElement;
        const bleed = container.parentElement;
        const abs = root?.parentElement;
        const wrap = abs?.parentElement;

        if (root) {
            root.classList.add(ROOT_CLASS);
            // 根的直接子节点里，除了包着滚动容器的 bleed 层，其余都是左右箭头
            for (const child of root.children) {
                if (child !== bleed) child.classList.add(ARROW_CLASS);
            }
        }
        if (bleed) bleed.classList.add(BLEED_CLASS);
        if (abs) abs.classList.add(ABS_CLASS);
        if (wrap) wrap.classList.add(WRAP_CLASS);

        container.classList.add(GRID_CLASS);
        container.dataset.xmgLayout = layout;
        container.dataset.xmgTotal = String(n);

        // 超过 4 图：只留前 4 张，第四张叠 +N
        slides.forEach((slide, i) => {
            slide.classList.toggle(OVERFLOW_CLASS, i >= 4);
            let more = slide.querySelector(`:scope > .${MORE_CLASS}`);
            if (i === 3 && n > 4) {
                if (!more) {
                    more = document.createElement("div");
                    more.className = MORE_CLASS;
                    slide.appendChild(more);
                }
                more.textContent = `+${n - 4}`;
            } else if (more) {
                more.remove();
            }
        });
    }

    function scan() {
        injectStyle();
        // 主选择器：新版轮播滚动容器；兜底：group/slides 根下的滚动层
        const containers = new Set();
        document.querySelectorAll("[data-scroll-fade]").forEach((el) => containers.add(el));
        document.querySelectorAll('[class*="group/slides"] [data-scroll-fade], [class*="group/slides"] .overflow-x-auto').forEach((el) => containers.add(el));
        containers.forEach(processContainer);
    }

    let scheduled = false;
    function scheduleScan() {
        if (scheduled) return;
        scheduled = true;
        // 合并一帧内的多次 DOM 变化，避免滚动加载时反复全量扫描
        requestAnimationFrame(() => {
            scheduled = false;
            scan();
        });
    }

    function start() {
        injectStyle();
        scan();
        const observer = new MutationObserver(scheduleScan);
        const target = document.documentElement;
        if (target) observer.observe(target, { childList: true, subtree: true });
        else document.addEventListener("DOMContentLoaded", () => {
            observer.observe(document.documentElement, { childList: true, subtree: true });
            scan();
        }, { once: true });
        window.addEventListener("load", scan, { once: true });
    }

    if (document.documentElement) start();
    else document.addEventListener("DOMContentLoaded", start, { once: true });
})();
