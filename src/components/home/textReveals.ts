/* Readable, one-shot text reveals for the home page.
 *
 * Text is never scrubbed by scroll position. Headings get a small line mask;
 * everything else gets a short opacity/translate fade. The original text stays
 * in the accessibility tree exactly once — there is no aria-label or hidden
 * duplicate sentence. */

interface TextRevealOptions {
  motionReduce: () => boolean;
  onLayout?: () => void;
  onFontsReady?: () => void;
  srOnlyClass?: string;
}

const TEXT_SELECTOR = [
  "main section:not(#top) h1",
  "main section:not(#top) h2",
  "main section:not(#top) h3",
  "main section:not(#top) p",
  "main section:not(#top) a",
].join(", ");

export function setupTextReveals({
  motionReduce,
  onLayout,
  onFontsReady,
  srOnlyClass,
}: TextRevealOptions): () => void {
  const blockElements = new Set<HTMLElement>();
  const fadeElements = new Set<HTMLElement>();
  const headingElements = new Set<HTMLElement>();
  const headingNodes = new Map<HTMLElement, Node[]>();
  const blockStates = new Map<HTMLElement, { on: boolean; revealed: boolean }>();
  const timeouts = new Set<number>();
  let disposed = false;
  let discoverNew = true;
  let resizeTimer: number | null = null;

  const later = (fn: () => void, delay: number) => {
    const id = window.setTimeout(() => {
      timeouts.delete(id);
      if (!disposed) fn();
    }, delay);
    timeouts.add(id);
  };

  const restoreHeading = (el: HTMLElement) => {
    const nodes = headingNodes.get(el);
    if (nodes) el.replaceChildren(...nodes);
  };

  const lineShell = (index: number) => {
    const outer = document.createElement("span");
    outer.setAttribute("data-text-line", "");
    outer.style.setProperty("--text-line-delay", `${Math.min(index * 70, 210)}ms`);
    const inner = document.createElement("span");
    inner.setAttribute("data-text-line-inner", "");
    outer.appendChild(inner);
    return { outer, inner };
  };

  /* Wrap plain-text h2s at their measured line boxes. The spans are only
     layout/masks: their combined textContent is the original sentence, with
     no duplicate accessibility node. Complex inline markup uses one safe
     whole-heading mask instead of being flattened. */
  const wrapHeading = (el: HTMLElement) => {
    if (disposed || motionReduce()) return;
    let nodes = headingNodes.get(el);
    if (!nodes) {
      nodes = Array.from(el.childNodes);
      headingNodes.set(el, nodes);
    }
    restoreHeading(el);

    const plain = nodes.length === 1 && nodes[0].nodeType === Node.TEXT_NODE;
    if (!plain) {
      const { outer, inner } = lineShell(0);
      inner.append(...nodes);
      el.appendChild(outer);
      return;
    }

    const node = nodes[0] as Text;
    const text = node.data;
    const words = Array.from(text.matchAll(/\S+/g), (match) => {
      const start = match.index ?? 0;
      return { start, end: start + match[0].length };
    });
    if (!words.length) return;

    const range = document.createRange();
    const tops: number[] = [];
    try {
      for (const word of words) {
        range.setStart(node, word.start);
        range.setEnd(node, word.end);
        const rects = Array.from(range.getClientRects()).filter(
          (rect) => rect.width > 0 && rect.height > 0,
        );
        if (!rects.length) throw new Error("word has no layout box");
        const top = rects[0].top;
        /* A word broken over several lines cannot be assigned to one mask. */
        if (rects.some((rect) => Math.abs(rect.top - top) > 2)) {
          throw new Error("word spans lines");
        }
        tops.push(top);
      }
    } catch {
      const { outer, inner } = lineShell(0);
      inner.appendChild(node);
      el.appendChild(outer);
      return;
    }

    const groups: number[][] = [];
    for (let i = 0; i < words.length; i += 1) {
      const group = groups[groups.length - 1];
      if (!group || Math.abs(tops[i] - tops[group[0]]) > 2) groups.push([i]);
      else group.push(i);
    }

    const fragment = document.createDocumentFragment();
    groups.forEach((group, groupIndex) => {
      /* Whitespace between two lines belongs to the preceding line. This
         keeps the concatenated text byte-for-byte identical to the source. */
      const start = groupIndex === 0 ? 0 : words[group[0]].start;
      const end = groupIndex + 1 < groups.length
        ? words[groups[groupIndex + 1][0]].start
        : text.length;
      const { outer, inner } = lineShell(groupIndex);
      inner.textContent = text.slice(start, end);
      fragment.appendChild(outer);
    });
    el.replaceChildren(fragment);
  };

  const isCandidate = (el: HTMLElement) => {
    /* Block containers own their descendants. data-no-write belonged to the
       removed scroll writer and must not exempt readable copy from this one. */
    /* The footer is a static colophon, not scroll-revealed reading copy. */
    if (el.closest("footer")) return false;
    if (el.closest("[data-reveal], [aria-hidden='true']")) return false;
    if (srOnlyClass && el.classList.contains(srOnlyClass)) return false;
    if (!el.textContent?.trim()) return false;
    if (el.matches("h1, h2, h3, p")) return true;
    return el.tagName === "A" && !el.closest("p") && !el.querySelector("h1, h2, h3, p");
  };

  const mark = (el: HTMLElement, settled = false) => {
    const block = el.hasAttribute("data-reveal");
    el.setAttribute(block ? "data-on" : "data-text-on", "");
    if (settled) el.setAttribute(block ? "data-revealed" : "data-text-settled", "");
  };

  const settleAll = () => {
    for (const el of [...blockElements, ...fadeElements, ...headingElements]) mark(el, true);
  };

  let startObserver: IntersectionObserver | null = null;
  let settleObserver: IntersectionObserver | null = null;
  let headingObserver: IntersectionObserver | null = null;

  const onStart = (entries: IntersectionObserverEntry[], observer: IntersectionObserver) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      const el = entry.target as HTMLElement;
      observer.unobserve(el);
      const onAttr = el.hasAttribute("data-reveal") ? "data-on" : "data-text-on";
      if (el.hasAttribute(onAttr)) continue;
      const atReadingLine = el.getBoundingClientRect().top <= innerHeight * 0.78;
      mark(el, atReadingLine);
      if (atReadingLine) {
        settleObserver?.unobserve(el);
        continue;
      }
      /* If the reader stops between the two thresholds, the time-based
         transition still finishes without waiting for another scroll. */
      later(() => {
        mark(el, true);
        settleObserver?.unobserve(el);
      }, 650);
    }
  };

  const onSettle = (entries: IntersectionObserverEntry[], observer: IntersectionObserver) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      const el = entry.target as HTMLElement;
      startObserver?.unobserve(el);
      headingObserver?.unobserve(el);
      observer.unobserve(el);
      /* A fast scroll or an anchor jump must never leave copy half-faded at
         the 78% reading line. This is a final state, not a scroll mask. */
      mark(el, true);
    }
  };

  const onHeading = (entries: IntersectionObserverEntry[], observer: IntersectionObserver) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      const el = entry.target as HTMLElement;
      observer.unobserve(el);
      if (el.hasAttribute("data-text-on")) continue;
      mark(el);
      /* 550 ms transform + at most 210 ms line stagger. */
      later(() => mark(el, true), 850);
    }
  };

  if (typeof IntersectionObserver !== "undefined") {
    /* Start as soon as copy enters the viewport; the 78% observer is the
       readability fail-safe for fast scrolls and anchor jumps. */
    startObserver = new IntersectionObserver(onStart, {
      threshold: 0,
      rootMargin: "0px",
    });
    settleObserver = new IntersectionObserver(onSettle, {
      threshold: 0,
      rootMargin: "0px 0px -22% 0px",
    });
    headingObserver = new IntersectionObserver(onHeading, {
      threshold: 0,
      rootMargin: "0px 0px -18% 0px",
    });
  }

  const observeAll = () => {
    if (!startObserver || !settleObserver || !headingObserver) {
      settleAll();
      return;
    }
    for (const el of [...blockElements, ...fadeElements]) {
      const block = el.hasAttribute("data-reveal");
      const onAttr = block ? "data-on" : "data-text-on";
      const settledAttr = block ? "data-revealed" : "data-text-settled";
      if (!el.hasAttribute(onAttr)) startObserver.observe(el);
      if (!el.hasAttribute(settledAttr)) settleObserver.observe(el);
    }
    for (const el of headingElements) {
      if (!el.hasAttribute("data-text-on")) headingObserver.observe(el);
      if (!el.hasAttribute("data-text-settled")) settleObserver.observe(el);
    }
  };

  const prepare = (refreshHeadings = false) => {
    if (disposed) return;
    for (const el of document.querySelectorAll<HTMLElement>(TEXT_SELECTOR)) {
      if (!isCandidate(el)) continue;
      const known = headingElements.has(el) || fadeElements.has(el);
      if (!discoverNew && !known) continue;
      if (el.matches("h2")) {
        headingElements.add(el);
        el.setAttribute("data-text-reveal", "heading");
        if (motionReduce()) restoreHeading(el);
        else if (!headingNodes.has(el) || refreshHeadings) {
          /* Re-measure on resize even after the reveal. Existing on/settled
             attributes keep the new line shells in their final state. */
          wrapHeading(el);
        }
      } else {
        fadeElements.add(el);
        el.setAttribute("data-text-reveal", "fade");
      }
    }
    for (const el of document.querySelectorAll<HTMLElement>("[data-reveal]")) {
      if (blockElements.has(el) || !discoverNew) continue;
      blockElements.add(el);
      blockStates.set(el, {
        on: el.hasAttribute("data-on"),
        revealed: el.hasAttribute("data-revealed"),
      });
    }
    if (motionReduce()) settleAll();
    else observeAll();
    onLayout?.();
  };

  const onResize = () => {
    if (resizeTimer !== null) window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(() => {
      resizeTimer = null;
      prepare(true);
    }, 100);
  };
  addEventListener("resize", onResize);
  document.fonts?.ready.then(() => {
    if (disposed) return;
    prepare(true);
    onFontsReady?.();
  });
  prepare();
  discoverNew = false;

  return () => {
    if (disposed) return;
    disposed = true;
    removeEventListener("resize", onResize);
    if (resizeTimer !== null) window.clearTimeout(resizeTimer);
    startObserver?.disconnect();
    settleObserver?.disconnect();
    headingObserver?.disconnect();
    for (const id of timeouts) window.clearTimeout(id);
    timeouts.clear();
    for (const el of headingElements) {
      restoreHeading(el);
      el.removeAttribute("data-text-reveal");
      el.removeAttribute("data-text-on");
      el.removeAttribute("data-text-settled");
    }
    for (const el of fadeElements) {
      el.removeAttribute("data-text-reveal");
      el.removeAttribute("data-text-on");
      el.removeAttribute("data-text-settled");
    }
    for (const [el, state] of blockStates) {
      if (state.on) el.setAttribute("data-on", "");
      else el.removeAttribute("data-on");
      if (state.revealed) el.setAttribute("data-revealed", "");
      else el.removeAttribute("data-revealed");
    }
  };
}
