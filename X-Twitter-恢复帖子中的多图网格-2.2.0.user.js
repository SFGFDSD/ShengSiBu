// ==UserScript==
// @name         X/Twitter - 恢复帖子中的多图网格
// @namespace    local.x-media-grid
// @version      2.2.0
// @description  恢复老版多图网格（2图并排 7:8 / 3图左大右二 / 4图 2x2 2:1）。新版 X 已彻底删除 rweb_media_carousel_enabled 开关，1.0.0 的改 flag 方案失效；本版直接把轮播 DOM 重构成老网格。超过 4 图（新版单帖最多 20 张）时只显示经典 2x2，第四格叠 +N，帖子高度与老版 4 图完全一致，不会变成一条超长的畸形帖子。桌面端/移动端、浅色/暗色通用。
// @match        https://x.com/*
// @match        https://twitter.com/*
// @run-at       document-start
// @grant        none
// ==/UserScript==

(() => {
    "use strict";

    /* ============================================================
     * 为什么 1.0.0 失效（2026-12 在真实站点实测的结论）
     * ------------------------------------------------------------
     * 1.0.0 靠改 __INITIAL_STATE__ 里的 rweb_media_carousel_enabled
     * 来关掉轮播。但新版 X：
     *   - __INITIAL_STATE__ 已改名 __INITIAL_DATA__，结构变成
     *     featureSwitchPayload.features（扁平 true/false）；
     *   - rweb_media_carousel_enabled 在线上全部 49 个 JS bundle 里
     *     已经搜不到（0 命中），开关被服务端彻底删除，轮播成了唯一
     *     渲染路径。所以改任何 flag 都没用。
     *
     * 2.0.0 起不再碰 flag，改为把轮播 DOM 就地重构成老网格：
     *   轮播滚动容器 [data-scroll-fade]  ->  CSS Grid
     *   每张 slide                      ->  网格 tile
     *   slide 里原有的 <a href=".../photo/N">、ALT 按钮、视频播放器
     *   全部原样保留，所以点开大图 / ALT / 播放视频的行为不变。
     *
     * 超过 4 图怎么办（新版单帖上限 20 张图片或视频）：
     *   老网格是为 <= 4 张设计的，20 张全平铺会把帖子撑成几屏高，
     *   又长又丑，完全没有老版的味道。本版的处理：
     *     只保留经典 2x2（前 4 张），第 4 格叠 "+N"
     *     （7 图 = +3，20 图 = +16）
     *   点第 4 格会打开第 4 张大图，在 X 原生大图里可以继续翻到
     *   第 5 张之后。帖子高度永远等于老版 4 图的高度。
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
    const TAG = "data-xmg";

    const CSS = `
/* ---------- 轮播滚动容器 -> 老网格 ---------- */
.${GRID_CLASS} {
  display: grid !important;
  overflow: hidden !important;
  overflow-x: hidden !important;
  overflow-y: hidden !important;
  scroll-snap-type: none !important;
  gap: 2px !important;
  padding: 0 !important;
  margin: 0 !important;
  border: 0 !important;
  border-radius: 16px !important;
  background: transparent !important;   /* 间隙露出帖子底色，浅色/暗色都自适应 */
  height: auto !important;
  width: 100% !important;
  max-width: 100% !important;
  box-sizing: border-box !important;
  touch-action: auto !important;
  scrollbar-width: none !important;
}

/* 2 图：左右各 7:8，整块 7:4 */
.${GRID_CLASS}[data-xmg-layout="2"] {
  grid-template-columns: 1fr 1fr !important;
  grid-template-rows: 1fr !important;
  aspect-ratio: 7 / 4 !important;
}
/* 3 图：左 7:8 跨两行，右边上下各 7:4 */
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
/* 4 图及以上：经典 2x2，每格 2:1，整块 2:1 */
.${GRID_CLASS}[data-xmg-layout="4"] {
  grid-template-columns: 1fr 1fr !important;
  grid-template-rows: 1fr 1fr !important;
  aspect-ratio: 2 / 1 !important;
}

/* ---------- 每张 slide -> tile ---------- */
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
  background: transparent !important;
}

/* 格子里第一层容器（视频/GIF 的外框常常写死 aspect-video）撑满格子，
   否则视频在 2:1 的格子里会留黑边 / 变形 */
.${GRID_CLASS} > * > div {
  width: 100% !important;
  height: 100% !important;
  max-width: none !important;
  max-height: none !important;
  aspect-ratio: auto !important;
  border-radius: 0 !important;
  border: 0 !important;
}
.${GRID_CLASS} > * img,
.${GRID_CLASS} > * video {
  width: 100% !important;
  height: 100% !important;
  max-width: none !important;
  max-height: none !important;
  object-fit: cover !important;
  display: block !important;
  border-radius: 0 !important;
}

/* ---------- 拆掉轮播的高度包装 / 出血 / 左右箭头 ---------- */
.${WRAP_CLASS} {
  padding-bottom: 0 !important;
  height: auto !important;
  aspect-ratio: auto !important;
}
.${ABS_CLASS} {
  position: relative !important;
  inset: auto !important;
  top: auto !important;
  bottom: auto !important;
  height: auto !important;
  padding-bottom: 0 !important;
}
.${ROOT_CLASS} {
  height: auto !important;
  aspect-ratio: auto !important;
  padding-bottom: 0 !important;
}
.${ROOT_CLASS} > .${BLEED_CLASS} {
  margin: 0 !important;
  height: auto !important;
  inset: auto !important;
}
.${ROOT_CLASS} > .${ARROW_CLASS} {
  display: none !important;
}

/* ---------- 超过 4 图：第 5 张之后不参与布局，第 4 格叠 +N ---------- */
/* 纯 CSS 保底：X 重渲染出新的 slide 时也绝不会把帖子撑高 */
.${GRID_CLASS}[data-xmg-layout="4"] > :nth-child(n + 5) {
  display: none !important;
}
.${GRID_CLASS} > .${OVERFLOW_CLASS} {
  display: none !important;
}
.${MORE_CLASS} {
  position: absolute !important;
  inset: 0 !important;
  display: flex !important;
  align-items: center !important;
  justify-content: center !important;
  background: rgba(0, 0, 0, 0.6) !important;
  color: #ffffff !important;
  font-family: Chirp, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif !important;
  font-weight: 700 !important;
  font-size: clamp(20px, 5vw, 30px) !important;
  line-height: 1 !important;
  letter-spacing: 0 !important;
  pointer-events: none !important;
  z-index: 5 !important;
  user-select: none !important;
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

    /** 该滚动容器是不是媒体轮播？避免误伤页面里其他横向滚动条 */
    function looksLikeCarousel(container, slides) {
        if (container.closest('[class*="group/slides"]')) return true;
        return slides.every((s) => s.querySelector('a[href*="/photo/"], a[href*="/video/"]'));
    }

    function processContainer(container) {
        if (!container || !container.isConnected) return;

        const slides = [...container.children].filter(isMediaSlide);
        const n = slides.length;
        if (n < 2) return;
        if (!looksLikeCarousel(container, slides)) return;

        const layout = n >= 4 ? "4" : String(n);
        // 除了类名/总数没变，还要确认 +N 角标和第 5 张之后的隐藏仍然有效；
        // X 重渲染会换掉 slide 节点，光看总数会漏掉这种情况
        const moreOk = n <= 4 || !!container.children[3]?.querySelector(`:scope > .${MORE_CLASS}`);
        const overflowOk = slides.slice(4).every((s) => s.classList.contains(OVERFLOW_CLASS));
        const already =
            container.classList.contains(GRID_CLASS) &&
            container.dataset.xmgTotal === String(n) &&
            container.dataset.xmgLayout === layout &&
            moreOk &&
            overflowOk;
        if (already) return;

        // 新版结构：.group/slides > (出血层) > [data-scroll-fade]
        const root =
            container.closest('[class*="group/slides"]') ||
            container.parentElement?.parentElement ||
            container.parentElement;
        const bleed = container.parentElement;
        const abs = root?.parentElement;
        const wrap = abs?.parentElement;

        if (root) {
            root.classList.add(ROOT_CLASS);
            // 根下除了包住滚动容器的出血层，其余都是左右翻页箭头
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
        container.setAttribute(TAG, "grid");
        container.setAttribute("data-xmg-scroll", "1");

        // 超过 4 图：只留前 4 张，第 4 张叠 +N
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

    /** 判断某个元素是不是「一排媒体卡片」的滚动容器 */
    function isSlideTray(el) {
        const kids = [...el.children];
        if (kids.length < 2) return false;
        return kids.every((k) => k.querySelector('img, video, a[href*="/photo/"], a[href*="/video/"]'));
    }

    /** 在轮播根节点里找出真正的滚动容器 */
    function findTray(root) {
        const known = root.querySelector("[data-scroll-fade], .overflow-x-auto, .xmg-grid, [data-xmg-scroll]");
        if (known) return known;
        // 兜底：X 换类名时按结构找（根节点都不大，开销可忽略）
        for (const el of root.querySelectorAll("div")) {
            if (isSlideTray(el)) return el;
        }
        return null;
    }

    function collectContainers() {
        const set = new Set();
        document.querySelectorAll("[data-scroll-fade]").forEach((el) => set.add(el));
        // 已处理过的容器复查一次，防止 X 重渲染把 class 冲掉
        document.querySelectorAll(".xmg-grid, [data-xmg-scroll]").forEach((el) => set.add(el));
        document.querySelectorAll('[class*="group/slides"]').forEach((root) => {
            const tray = findTray(root);
            if (tray) set.add(tray);
        });
        return set;
    }

    function scan() {
        injectStyle();
        collectContainers().forEach(processContainer);
    }

    let scheduled = false;
    function scheduleScan() {
        if (scheduled) return;
        scheduled = true;
        // 合并一帧内的多次 DOM 变化，滚动加载时不做无谓的全量扫描
        requestAnimationFrame(() => {
            scheduled = false;
            scan();
        });
    }

    function start() {
        injectStyle();
        scan();

        const target = document.documentElement;
        if (target) {
            new MutationObserver(scheduleScan).observe(target, { childList: true, subtree: true });
        } else {
            document.addEventListener(
                "DOMContentLoaded",
                () => {
                    new MutationObserver(scheduleScan).observe(document.documentElement, {
                        childList: true,
                        subtree: true,
                    });
                    scan();
                },
                { once: true }
            );
        }

        window.addEventListener("load", scan, { once: true });
        // 兜底：X 有时会整块重渲染把 className 冲掉，定时补一次（已处理的会被跳过，开销极小）
        setInterval(scan, 1200);
        // 前进/后退、从大图返回时也重新校对一次
        window.addEventListener("popstate", scheduleScan);
        document.addEventListener("visibilitychange", scheduleScan);
    }

    if (document.documentElement) start();
    else document.addEventListener("DOMContentLoaded", start, { once: true });
})();
