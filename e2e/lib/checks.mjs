import assert from 'node:assert/strict';

export async function assertCleanRuntime(
  page,
  {
    allowStatuses = [],
    allowConsolePatterns = [],
    allowNetworkFailedPatterns = [],
    ignoreBenignEventSourceClose = true,
    failOnAssetErrors = true,
  } = {}
) {
  const allowedStatusSet = new Set(allowStatuses);

  const unexpectedConsole = (page.consoleErrors || []).filter((entry) => {
    const text = entry?.text || '';
    return !allowConsolePatterns.some((pat) =>
      pat instanceof RegExp ? pat.test(text) : text.includes(String(pat))
    );
  });

  const unexpectedPageErrors = page.pageErrors || [];

  const unexpected5xx = (page.http5xx || []).filter((entry) => !allowedStatusSet.has(entry.status));

  const unexpectedAssetErrors = failOnAssetErrors
    ? (page.httpErrors || []).filter(
        (entry) =>
          (entry.resourceType === 'Stylesheet' || entry.resourceType === 'Script') &&
          entry.status >= 400 &&
          !allowedStatusSet.has(entry.status)
      )
    : [];

  const unexpectedNetFailed = (page.networkFailed || []).filter((entry) => {
    if (entry.canceled) return false;
    if (
      ignoreBenignEventSourceClose &&
      entry.type === 'EventSource' &&
      (entry.errorText === 'net::ERR_INCOMPLETE_CHUNKED_ENCODING' ||
        entry.errorText === 'net::ERR_ABORTED')
    ) {
      return false;
    }
    const msg = `${entry.url} ${entry.errorText}`;
    return !allowNetworkFailedPatterns.some((pat) =>
      pat instanceof RegExp ? pat.test(msg) : msg.includes(String(pat))
    );
  });

  const problems = [];
  if (unexpectedConsole.length > 0) {
    problems.push(
      `Console errors (${unexpectedConsole.length}):\n  - ${unexpectedConsole.map((e) => e.text).join('\n  - ')}`
    );
  }
  if (unexpectedPageErrors.length > 0) {
    problems.push(
      `Uncaught page errors (${unexpectedPageErrors.length}):\n  - ${unexpectedPageErrors.map((e) => e.message).join('\n  - ')}`
    );
  }
  if (unexpected5xx.length > 0) {
    problems.push(
      `HTTP 5xx responses (${unexpected5xx.length}):\n  - ${unexpected5xx.map((e) => `${e.status} ${e.method} ${e.url}`).join('\n  - ')}`
    );
  }
  if (unexpectedAssetErrors.length > 0) {
    problems.push(
      `Stylesheet/Script HTTP errors (${unexpectedAssetErrors.length}):\n  - ${unexpectedAssetErrors.map((e) => `${e.status} ${e.resourceType} ${e.url}`).join('\n  - ')}`
    );
  }
  if (unexpectedNetFailed.length > 0) {
    problems.push(
      `Network failures (${unexpectedNetFailed.length}):\n  - ${unexpectedNetFailed.map((e) => `${e.errorText} ${e.url}`).join('\n  - ')}`
    );
  }

  if (problems.length > 0) {
    throw new Error(`Runtime cleanliness check failed:\n${problems.join('\n')}`);
  }

  return { ok: true };
}

export async function assertDeepBlackCanvas(
  page,
  { maxLuminance = 0.045, minLightLuminance = 0.75, theme = 'auto' } = {}
) {
  const result = await page.eval(
    (opts) => {
      const canvas = document.createElement('canvas');
      canvas.width = 1;
      canvas.height = 1;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });

      function parseCssColor(raw) {
        if (!raw || raw === 'transparent' || raw === 'none') return { r: 0, g: 0, b: 0, a: 0 };
        const m = raw.match(
          /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/i
        );
        if (m) {
          let a = 1;
          if (m[4] !== undefined) {
            a = m[4].endsWith('%') ? parseFloat(m[4]) / 100 : parseFloat(m[4]);
          }
          return { r: Number(m[1]), g: Number(m[2]), b: Number(m[3]), a };
        }
        if (!ctx) return { r: 0, g: 0, b: 0, a: 0 };
        ctx.clearRect(0, 0, 1, 1);
        ctx.fillStyle = 'rgba(0,0,0,0)';
        ctx.fillStyle = raw;
        ctx.fillRect(0, 0, 1, 1);
        const data = ctx.getImageData(0, 0, 1, 1).data;
        return { r: data[0], g: data[1], b: data[2], a: data[3] / 255 };
      }

      function relLum({ r, g, b }) {
        const toLin = (c) => {
          const s = c / 255;
          return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
        };
        return 0.2126 * toLin(r) + 0.7152 * toLin(g) + 0.0722 * toLin(b);
      }

      function blendOver(fg, bg) {
        const a = fg.a ?? 1;
        return {
          r: fg.r * a + bg.r * (1 - a),
          g: fg.g * a + bg.g * (1 - a),
          b: fg.b * a + bg.b * (1 - a),
          a: 1,
        };
      }

      const detectedTheme =
        opts.theme === 'auto'
          ? document.documentElement.dataset.theme === 'light'
            ? 'light'
            : 'dark'
          : opts.theme;

      const rootFallback = { r: 255, g: 255, b: 255, a: 1 };

      function effectiveBg(el) {
        if (!el) return rootFallback;
        const chain = [];
        let cur = el;
        while (cur && cur.nodeType === 1) {
          chain.unshift(cur);
          cur = cur.parentElement;
        }
        let acc = rootFallback;
        for (const node of chain) {
          const bgStr = window.getComputedStyle(node).backgroundColor;
          const parsed = parseCssColor(bgStr);
          if (parsed.a > 0.01) {
            acc = blendOver(parsed, acc);
          }
        }
        return acc;
      }

      const mainEl = document.querySelector('main') || document.body.firstElementChild || document.body;
      const canvasNodes = new Set([document.documentElement, document.body]);
      let walk = mainEl;
      while (walk && walk.nodeType === 1) {
        canvasNodes.add(walk);
        walk = walk.parentElement;
      }
      let hasExplicitCanvasBg = false;
      for (const node of canvasNodes) {
        if (!node) continue;
        const parsed = parseCssColor(window.getComputedStyle(node).backgroundColor);
        if (parsed.a > 0.5) {
          hasExplicitCanvasBg = true;
          break;
        }
      }

      const bodyBg = effectiveBg(document.body);
      const mainBg = effectiveBg(mainEl);

      const bodyLum = relLum(bodyBg);
      const mainLum = relLum(mainBg);

      const cinemaEls = Array.from(document.querySelectorAll('.cinema-stage'));
      const cinemaLums = cinemaEls
        .filter((el) => {
          const r = el.getBoundingClientRect();
          return r.width > 0 && r.height > 0;
        })
        .map((el) => relLum(effectiveBg(el)));

      return {
        detectedTheme,
        hasExplicitCanvasBg,
        bodyBg,
        mainBg,
        bodyLum,
        mainLum,
        cinemaLums,
        rawBodyBg: window.getComputedStyle(document.body).backgroundColor,
        rawMainBg: mainEl ? window.getComputedStyle(mainEl).backgroundColor : null,
      };
    },
    { theme }
  );

  assert.ok(
    result.hasExplicitCanvasBg,
    `Root canvas (html/body/main) has no opaque background (rawBody=${result.rawBodyBg}, rawMain=${result.rawMainBg}); page may be unstyled or about:blank`
  );

  if (result.detectedTheme === 'dark') {
    assert.ok(
      result.bodyLum <= maxLuminance,
      `Dark canvas body luminance ${result.bodyLum.toFixed(4)} exceeds max ${maxLuminance} (raw=${result.rawBodyBg})`
    );
    assert.ok(
      result.mainLum <= maxLuminance,
      `Dark canvas main luminance ${result.mainLum.toFixed(4)} exceeds max ${maxLuminance} (raw=${result.rawMainBg})`
    );
  } else {
    const surfaceLum = Math.max(result.bodyLum, result.mainLum);
    assert.ok(
      surfaceLum >= minLightLuminance,
      `Light canvas luminance ${surfaceLum.toFixed(4)} is below min ${minLightLuminance} (body=${result.bodyLum.toFixed(4)}, main=${result.mainLum.toFixed(4)})`
    );
    for (const cLum of result.cinemaLums) {
      assert.ok(
        cLum <= maxLuminance,
        `.cinema-stage must remain deep dark in light mode, got luminance ${cLum.toFixed(4)} > ${maxLuminance}`
      );
    }
  }

  return result;
}

export async function assertIridescentRgbAccents(
  page,
  {
    minAccentMatches = 1,
    maxSaturatedBlockRatio = 0.25,
    minMultiHueGradients = 0,
    minGradientHues = 2,
  } = {}
) {
  const result = await page.eval(
    (opts) => {
      const canvas = document.createElement('canvas');
      canvas.width = 1;
      canvas.height = 1;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });

      function parseCssColor(raw) {
        if (!raw || raw === 'transparent' || raw === 'none') return null;
        const m = raw.match(
          /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/i
        );
        if (m) {
          let a = 1;
          if (m[4] !== undefined) {
            a = m[4].endsWith('%') ? parseFloat(m[4]) / 100 : parseFloat(m[4]);
          }
          return { r: Number(m[1]), g: Number(m[2]), b: Number(m[3]), a };
        }
        if (!ctx) return null;
        try {
          ctx.clearRect(0, 0, 1, 1);
          ctx.fillStyle = 'rgba(0,0,0,0)';
          ctx.fillStyle = raw;
          ctx.fillRect(0, 0, 1, 1);
          const d = ctx.getImageData(0, 0, 1, 1).data;
          return { r: d[0], g: d[1], b: d[2], a: d[3] / 255 };
        } catch {
          return null;
        }
      }

      function isChromatic(c, threshold = 25) {
        if (!c || c.a < 0.04) return false;
        const spread = Math.max(c.r, c.g, c.b) - Math.min(c.r, c.g, c.b);
        return spread >= threshold;
      }

      function countGradientChromaticStops(bgImage) {
        if (!bgImage || bgImage === 'none' || !bgImage.includes('gradient(')) return 0;
        const colorMatches =
          bgImage.match(/(?:rgba?|hsla?|oklch|oklab|color)\([^)]+\)|#[0-9a-fA-F]{3,8}/g) || [];
        const hues = new Set();
        for (const token of colorMatches) {
          const parsed = parseCssColor(token);
          if (isChromatic(parsed, 22)) {
            const bucket = `${Math.round(parsed.r / 40)}-${Math.round(parsed.g / 40)}-${Math.round(parsed.b / 40)}`;
            hues.add(bucket);
          }
        }
        return hues.size;
      }

      const viewportArea = Math.max(1, window.innerWidth * window.innerHeight);
      const candidates = Array.from(
        document.querySelectorAll('button, a, header, section, div, span, [role="tab"], [role="status"]')
      ).slice(0, 2500);

      let accentMatches = 0;
      let multiHueGradientMatches = 0;
      const samples = [];
      const oversizedBlocks = [];

      for (const el of candidates) {
        const rect = el.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) continue;
        const cs = window.getComputedStyle(el);
        if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) < 0.05) {
          continue;
        }

        const bgParsed = parseCssColor(cs.backgroundColor);
        const areaRatio = (rect.width * rect.height) / viewportArea;
        if (
          bgParsed &&
          bgParsed.a >= 0.5 &&
          isChromatic(bgParsed, 50) &&
          areaRatio > opts.maxSaturatedBlockRatio
        ) {
          oversizedBlocks.push({
            tag: el.tagName.toLowerCase(),
            areaRatio: Number(areaRatio.toFixed(3)),
            bg: cs.backgroundColor,
          });
        }

        let elMatched = false;
        let elMultiHue = false;
        const stylesToInspect = [
          cs,
          window.getComputedStyle(el, '::before'),
          window.getComputedStyle(el, '::after'),
        ];

        for (let idx = 0; idx < stylesToInspect.length; idx++) {
          const st = stylesToInspect[idx];
          if (!st) continue;
          if (idx > 0) {
            if (
              !st.content ||
              st.content === 'none' ||
              st.display === 'none' ||
              st.visibility === 'hidden' ||
              parseFloat(st.opacity || '1') < 0.05
            ) {
              continue;
            }
          }

          const distinctHues = countGradientChromaticStops(st.backgroundImage);
          if (distinctHues >= opts.minGradientHues) {
            elMultiHue = true;
          }
          if (distinctHues >= 3) {
            elMatched = true;
          }

          if (!elMatched) {
            const sides = [
              [st.borderTopStyle, st.borderTopWidth, st.borderTopColor],
              [st.borderRightStyle, st.borderRightWidth, st.borderRightColor],
              [st.borderBottomStyle, st.borderBottomWidth, st.borderBottomColor],
              [st.borderLeftStyle, st.borderLeftWidth, st.borderLeftColor],
              [st.outlineStyle, st.outlineWidth, st.outlineColor],
            ];
            for (const [styleVal, widthVal, colorVal] of sides) {
              if (
                styleVal &&
                styleVal !== 'none' &&
                styleVal !== 'hidden' &&
                parseFloat(widthVal || '0') > 0 &&
                isChromatic(parseCssColor(colorVal), 25)
              ) {
                elMatched = true;
                break;
              }
            }
          }

          if (!elMatched && st.boxShadow && st.boxShadow !== 'none') {
            const shadowColors =
              st.boxShadow.match(/(?:rgba?|hsla?|oklch|oklab|color)\([^)]+\)|#[0-9a-fA-F]{3,8}/g) || [];
            if (shadowColors.some((sc) => isChromatic(parseCssColor(sc), 25))) {
              elMatched = true;
            }
          }
        }

        if (elMultiHue) {
          multiHueGradientMatches++;
        }
        if (elMatched) {
          accentMatches++;
          if (samples.length < 6) {
            samples.push({
              tag: el.tagName.toLowerCase(),
              text: (el.textContent || '').trim().slice(0, 40),
            });
          }
        }
      }

      // Also check SVG chromatic strokes/fills
      if (accentMatches < opts.minAccentMatches) {
        const svgShapes = Array.from(document.querySelectorAll('svg path, svg circle, svg rect, svg linearGradient stop')).slice(0, 200);
        for (const node of svgShapes) {
          const cs = window.getComputedStyle(node);
          const stroke = parseCssColor(cs.stroke);
          const fill = parseCssColor(cs.fill);
          const stop = parseCssColor(cs.stopColor);
          if (isChromatic(stroke, 25) || isChromatic(fill, 25) || isChromatic(stop, 25)) {
            accentMatches++;
            break;
          }
        }
      }

      return { accentMatches, multiHueGradientMatches, samples, oversizedBlocks };
    },
    { maxSaturatedBlockRatio, minAccentMatches, minGradientHues }
  );

  assert.equal(
    result.oversizedBlocks.length,
    0,
    `Found oversized saturated solid background blocks (> ${(maxSaturatedBlockRatio * 100).toFixed(0)}% viewport): ${JSON.stringify(result.oversizedBlocks)}`
  );

  assert.ok(
    result.accentMatches >= minAccentMatches,
    `Expected at least ${minAccentMatches} iridescent/chromatic RGB accent(s), found ${result.accentMatches}`
  );

  if (minMultiHueGradients > 0) {
    assert.ok(
      result.multiHueGradientMatches >= minMultiHueGradients,
      `Expected at least ${minMultiHueGradients} visible multi-hue gradient(s) (>= ${minGradientHues} hues), found ${result.multiHueGradientMatches}`
    );
  }

  return result;
}

export async function assertLegibleContrast(
  page,
  { minNormalRatio = 4.5, minLargeRatio = 3.0, maxFailuresToReport = 10, containerSelector = 'body' } = {}
) {
  const result = await page.eval(
    (opts) => {
      const canvas = document.createElement('canvas');
      canvas.width = 1;
      canvas.height = 1;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });

      function parseCssColor(raw) {
        if (!raw || raw === 'transparent' || raw === 'none') return { r: 0, g: 0, b: 0, a: 0 };
        const m = raw.match(
          /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/i
        );
        if (m) {
          let a = 1;
          if (m[4] !== undefined) {
            a = m[4].endsWith('%') ? parseFloat(m[4]) / 100 : parseFloat(m[4]);
          }
          return { r: Number(m[1]), g: Number(m[2]), b: Number(m[3]), a };
        }
        if (!ctx) return { r: 0, g: 0, b: 0, a: 0 };
        try {
          ctx.clearRect(0, 0, 1, 1);
          ctx.fillStyle = 'rgba(0,0,0,0)';
          ctx.fillStyle = raw;
          ctx.fillRect(0, 0, 1, 1);
          const d = ctx.getImageData(0, 0, 1, 1).data;
          return { r: d[0], g: d[1], b: d[2], a: d[3] / 255 };
        } catch {
          return { r: 0, g: 0, b: 0, a: 0 };
        }
      }

      function relLum({ r, g, b }) {
        const toLin = (c) => {
          const s = c / 255;
          return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
        };
        return 0.2126 * toLin(r) + 0.7152 * toLin(g) + 0.0722 * toLin(b);
      }

      function contrastRatio(c1, c2) {
        const l1 = relLum(c1);
        const l2 = relLum(c2);
        const hi = Math.max(l1, l2);
        const lo = Math.min(l1, l2);
        return (hi + 0.05) / (lo + 0.05);
      }

      function blendOver(fg, bg) {
        const a = fg.a ?? 1;
        return {
          r: fg.r * a + bg.r * (1 - a),
          g: fg.g * a + bg.g * (1 - a),
          b: fg.b * a + bg.b * (1 - a),
          a: 1,
        };
      }

      const rootFallback = { r: 255, g: 255, b: 255, a: 1 };

      function estimateGradientLayer(cs) {
        const bgImg = cs.backgroundImage || '';
        if (!bgImg.includes('gradient(')) return null;
        const nodeBgClip = cs.backgroundClip || cs.webkitBackgroundClip || '';
        if (nodeBgClip.includes('text')) return null;
        const maskImg = cs.maskImage || 'none';
        const webkitMaskImg = cs.webkitMaskImage || 'none';
        if (maskImg !== 'none' || webkitMaskImg !== 'none') return null;

        const tokens =
          bgImg.match(
            /\btransparent\b|(?:rgba?|hsla?|oklch|oklab|color)\([^)]+\)|#[0-9a-fA-F]{3,8}/gi
          ) || [];
        if (tokens.length === 0) return null;

        let sumA = 0;
        let sumR = 0;
        let sumG = 0;
        let sumB = 0;
        let count = 0;
        for (const tok of tokens) {
          const c = parseCssColor(tok);
          count++;
          if (c.a > 0) {
            sumA += c.a;
            sumR += c.r * c.a;
            sumG += c.g * c.a;
            sumB += c.b * c.a;
          }
        }
        if (count === 0 || sumA <= 0.01) return null;
        return {
          r: sumR / sumA,
          g: sumG / sumA,
          b: sumB / sumA,
          a: Math.min(1, sumA / count),
        };
      }

      const csCache = new Map();
      function getCs(node) {
        let cached = csCache.get(node);
        if (!cached) {
          cached = window.getComputedStyle(node);
          csCache.set(node, cached);
        }
        return cached;
      }

      const rectCache = new Map();
      function getRect(node) {
        let cached = rectCache.get(node);
        if (!cached) {
          cached = node.getBoundingClientRect();
          rectCache.set(node, cached);
        }
        return cached;
      }

      function resolveSiblingBackdrops(node, childNode, cx, cy) {
        if (!node || !childNode || !node.children || node.children.length < 2) return [];
        const nodeCs = getCs(node);
        const parentDisp = nodeCs.display || '';
        const isFlexOrGrid = parentDisp.includes('flex') || parentDisp.includes('grid');

        const childCs = getCs(childNode);
        const childZApplies = childCs.position !== 'static' || isFlexOrGrid;
        const childHasExplicitZ = childZApplies && childCs.zIndex !== 'auto';
        const childZ = childHasExplicitZ ? Number(childCs.zIndex) : 0;
        const childCreatesLayer6 =
          childCs.position !== 'static' ||
          childHasExplicitZ ||
          parseFloat(childCs.opacity || '1') < 1 ||
          (childCs.transform && childCs.transform !== 'none') ||
          (childCs.filter && childCs.filter !== 'none') ||
          (childCs.backdropFilter && childCs.backdropFilter !== 'none') ||
          childCs.isolation === 'isolate' ||
          (childCs.mixBlendMode && childCs.mixBlendMode !== 'normal');

        const children = Array.from(node.children);
        const childDomIndex = children.indexOf(childNode);
        if (childDomIndex === -1) return [];

        const matched = [];
        for (let idx = 0; idx < children.length; idx++) {
          const sib = children[idx];
          if (sib === childNode) continue;

          const sibCs = getCs(sib);
          if (sibCs.position !== 'absolute' && sibCs.position !== 'fixed') continue;
          if (sibCs.display === 'none' || sibCs.visibility === 'hidden') continue;
          const sibOpacity = parseFloat(sibCs.opacity || '1');
          if (sibOpacity <= 0.01) continue;

          const sibRect = getRect(sib);
          if (sibRect.width <= 0 || sibRect.height <= 0) continue;
          if (cx < sibRect.left || cx > sibRect.right || cy < sibRect.top || cy > sibRect.bottom) {
            continue;
          }

          const sibZ = sibCs.zIndex === 'auto' ? 0 : Number(sibCs.zIndex);
          if (!Number.isFinite(sibZ)) continue;

          let behind = false;
          if (sibZ < 0) {
            if (!childHasExplicitZ || childZ >= 0) {
              behind = true;
            } else if (sibZ < childZ || (sibZ === childZ && idx < childDomIndex)) {
              behind = true;
            }
          } else if (childHasExplicitZ) {
            if (sibZ < childZ || (sibZ === childZ && idx < childDomIndex)) {
              behind = true;
            }
          } else if (sibZ === 0 && childCreatesLayer6 && idx < childDomIndex) {
            behind = true;
          }

          if (!behind) continue;

          const parsedBg = parseCssColor(sibCs.backgroundColor);
          const gradLayer = estimateGradientLayer(sibCs);
          const hasBgColor = parsedBg.a > 0.01;
          const hasGrad = Boolean(gradLayer && gradLayer.a > 0.01);
          if (!hasBgColor && !hasGrad) continue;

          matched.push({
            node: sib,
            sibZ,
            domIndex: idx,
            opacity: sibOpacity,
            parsedBg: hasBgColor ? parsedBg : null,
            gradLayer: hasGrad ? gradLayer : null,
          });
        }

        matched.sort((a, b) => (a.sibZ !== b.sibZ ? a.sibZ - b.sibZ : a.domIndex - b.domIndex));
        return matched;
      }

      function createsStackingContext(node) {
        if (node === document.documentElement) return true;
        const cs = getCs(node);
        if (cs.position === 'fixed' || cs.position === 'sticky') return true;
        const parent = node.parentElement;
        const parentDisp = parent ? getCs(parent).display || '' : '';
        const zApplies =
          cs.position !== 'static' || parentDisp.includes('flex') || parentDisp.includes('grid');
        if (zApplies && cs.zIndex !== 'auto') return true;
        if (parseFloat(cs.opacity || '1') < 1) return true;
        if (cs.transform && cs.transform !== 'none') return true;
        if (cs.filter && cs.filter !== 'none') return true;
        if (cs.backdropFilter && cs.backdropFilter !== 'none') return true;
        if (cs.isolation === 'isolate') return true;
        if (cs.mixBlendMode && cs.mixBlendMode !== 'normal') return true;
        if (cs.clipPath && cs.clipPath !== 'none') return true;
        if (
          (cs.maskImage && cs.maskImage !== 'none') ||
          (cs.webkitMaskImage && cs.webkitMaskImage !== 'none')
        ) {
          return true;
        }
        if (cs.contain && cs.contain !== 'none') {
          const containParts = cs.contain.split(/\s+/);
          if (
            containParts.some(
              (p) => p === 'layout' || p === 'paint' || p === 'strict' || p === 'content'
            )
          ) {
            return true;
          }
        }
        if (cs.willChange && cs.willChange !== 'auto') {
          const wcParts = cs.willChange.split(',').map((s) => s.trim().toLowerCase());
          if (
            wcParts.some(
              (p) =>
                p === 'transform' ||
                p === 'opacity' ||
                p === 'filter' ||
                p === 'backdrop-filter' ||
                p === 'clip-path' ||
                p === 'mask'
            )
          ) {
            return true;
          }
        }
        return false;
      }

      function resolveNegativeChildBackdrops(node, cx, cy) {
        if (!node || !node.children || node.children.length === 0) return [];
        const children = Array.from(node.children);
        const matched = [];
        for (let idx = 0; idx < children.length; idx++) {
          const sib = children[idx];
          const sibCs = getCs(sib);
          if (sibCs.position !== 'absolute' && sibCs.position !== 'fixed') continue;
          if (sibCs.display === 'none' || sibCs.visibility === 'hidden') continue;
          const sibOpacity = parseFloat(sibCs.opacity || '1');
          if (sibOpacity <= 0.01) continue;

          const sibRect = getRect(sib);
          if (sibRect.width <= 0 || sibRect.height <= 0) continue;
          if (cx < sibRect.left || cx > sibRect.right || cy < sibRect.top || cy > sibRect.bottom) {
            continue;
          }

          if (sibCs.zIndex === 'auto') continue;
          const sibZ = Number(sibCs.zIndex);
          if (!Number.isFinite(sibZ) || sibZ >= 0) continue;

          const parsedBg = parseCssColor(sibCs.backgroundColor);
          const gradLayer = estimateGradientLayer(sibCs);
          const hasBgColor = parsedBg.a > 0.01;
          const hasGrad = Boolean(gradLayer && gradLayer.a > 0.01);
          if (!hasBgColor && !hasGrad) continue;

          matched.push({
            node: sib,
            sibZ,
            domIndex: idx,
            opacity: sibOpacity,
            parsedBg: hasBgColor ? parsedBg : null,
            gradLayer: hasGrad ? gradLayer : null,
          });
        }
        matched.sort((a, b) => (a.sibZ !== b.sibZ ? a.sibZ - b.sibZ : a.domIndex - b.domIndex));
        return matched;
      }

      function sortBackdrops(a, b) {
        if (a.sibZ !== b.sibZ) return a.sibZ - b.sibZ;
        if (a.node && b.node && a.node !== b.node) {
          const pos = a.node.compareDocumentPosition(b.node);
          if (pos & Node.DOCUMENT_POSITION_FOLLOWING) return -1;
          if (pos & Node.DOCUMENT_POSITION_PRECEDING) return 1;
        }
        return a.domIndex - b.domIndex;
      }

      function effectiveBgAndOpacity(el, elRect = null) {
        const r = elRect || getRect(el);
        const cx = r.left + r.width / 2;
        const cy = r.top + r.height / 2;

        const chain = [];
        let cur = el;
        while (cur && cur.nodeType === 1) {
          chain.unshift(cur);
          cur = cur.parentElement;
        }

        const nearestSc = new Array(chain.length);
        let currentSc = 0;
        for (let k = 0; k < chain.length; k++) {
          if (k === 0 || createsStackingContext(chain[k])) {
            currentSc = k;
          }
          nearestSc[k] = currentSc;
        }

        const negBucket = Array.from({ length: chain.length }, () => []);
        const posBucket = Array.from({ length: chain.length }, () => []);

        for (let i = 0; i < chain.length - 1; i++) {
          const sibBackdrops = resolveSiblingBackdrops(chain[i], chain[i + 1], cx, cy);
          for (const bd of sibBackdrops) {
            if (bd.sibZ < 0) {
              negBucket[nearestSc[i]].push(bd);
            } else {
              posBucket[i].push(bd);
            }
          }
        }

        const selfChildBackdrops = resolveNegativeChildBackdrops(el, cx, cy);
        if (selfChildBackdrops.length > 0) {
          const selfScIdx = nearestSc[chain.length - 1];
          for (const bd of selfChildBackdrops) {
            negBucket[selfScIdx].push(bd);
          }
        }

        let bg = rootFallback;
        let opacity = 1;
        const blendBackdrops = (list) => {
          for (const bd of list) {
            if (bd.parsedBg) {
              bg = blendOver({ ...bd.parsedBg, a: bd.parsedBg.a * bd.opacity }, bg);
            }
            if (bd.gradLayer) {
              bg = blendOver({ ...bd.gradLayer, a: bd.gradLayer.a * bd.opacity }, bg);
            }
          }
        };
        for (let i = 0; i < chain.length; i++) {
          const node = chain[i];
          const cs = getCs(node);
          opacity *= parseFloat(cs.opacity || '1');

          const parsedBg = parseCssColor(cs.backgroundColor);
          if (parsedBg.a > 0.01) {
            bg = blendOver(parsedBg, bg);
          }
          const gradLayer = estimateGradientLayer(cs);
          if (gradLayer && gradLayer.a > 0.01) {
            bg = blendOver(gradLayer, bg);
          }
          if (negBucket[i].length > 0) {
            negBucket[i].sort(sortBackdrops);
            blendBackdrops(negBucket[i]);
          }
          if (i < chain.length - 1 && posBucket[i].length > 0) {
            posBucket[i].sort(sortBackdrops);
            blendBackdrops(posBucket[i]);
          }
        }
        return { bg, opacity };
      }

      function descriptor(el) {
        const id = el.id ? `#${el.id}` : '';
        const role = el.getAttribute('role') ? `[role="${el.getAttribute('role')}"]` : '';
        return `${el.tagName.toLowerCase()}${id}${role}`;
      }

      const root = document.querySelector(opts.containerSelector) || document.body;
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
      const failures = [];
      let checked = 0;

      let node = walker.currentNode;
      while (node) {
        const el = node;
        node = walker.nextNode();

        const tag = el.tagName;
        if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'NOSCRIPT' || tag === 'SVG' || tag === 'OPTION') {
          continue;
        }
        if (el.getAttribute('aria-hidden') === 'true') continue;
        if (typeof el.className === 'string' && el.className.includes('sr-only')) continue;
        if (el.closest('[aria-hidden="true"], .sr-only')) continue;
        if (el.matches('button:disabled, [aria-disabled="true"]')) continue;

        // Only check elements that directly own visible text
        let directText = '';
        for (const child of el.childNodes) {
          if (child.nodeType === 3) {
            directText += child.nodeValue || '';
          }
        }
        directText = directText.trim();
        if (!directText) continue;

        const rect = getRect(el);
        if (rect.width <= 1 || rect.height <= 1) continue;

        const cs = getCs(el);
        if (cs.display === 'none' || cs.visibility === 'hidden') continue;
        const fontSize = parseFloat(cs.fontSize || '14');
        if (fontSize < 6) continue;

        const { bg, opacity } = effectiveBgAndOpacity(el, rect);
        if (opacity < 0.1) continue;

        const bgClip = cs.backgroundClip || cs.webkitBackgroundClip || '';
        const fillColorRaw = cs.webkitTextFillColor || cs.color;
        let fg = parseCssColor(fillColorRaw);

        if ((fg.a < 0.05 || fillColorRaw === 'rgba(0, 0, 0, 0)') && bgClip.includes('text')) {
          // Extract gradient stops and evaluate worst-case contrast across visible stops
          const stops =
            (cs.backgroundImage || '').match(
              /(?:rgba?|hsla?|oklch|oklab|color)\([^)]+\)|#[0-9a-fA-F]{3,8}/g
            ) || [];
          let worstFg = null;
          let worstRatio = Infinity;
          for (const st of stops) {
            const c = parseCssColor(st);
            if (c.a > 0.05) {
              const composited = blendOver({ ...c, a: c.a * opacity }, bg);
              const r = contrastRatio(composited, bg);
              if (r < worstRatio) {
                worstRatio = r;
                worstFg = composited;
              }
            }
          }
          if (worstFg) {
            fg = worstFg;
          } else {
            fg = { ...bg, a: 1 };
          }
        } else {
          if (fg.a < 0.05) continue;
          fg = blendOver({ ...fg, a: fg.a * opacity }, bg);
        }

        const fontWeight = parseInt(cs.fontWeight || '400', 10) || 400;
        const isLarge = fontSize >= 24 || (fontSize >= 18.66 && fontWeight >= 700);
        const minRequired = isLarge ? opts.minLargeRatio : opts.minNormalRatio;
        const ratio = contrastRatio(fg, bg);
        checked++;

        if (ratio < minRequired) {
          failures.push({
            selector: descriptor(el),
            text: directText.slice(0, 60),
            ratio: Number(ratio.toFixed(2)),
            required: minRequired,
            fg: `rgb(${Math.round(fg.r)}, ${Math.round(fg.g)}, ${Math.round(fg.b)})`,
            bg: `rgb(${Math.round(bg.r)}, ${Math.round(bg.g)}, ${Math.round(bg.b)})`,
          });
        }
      }

      return {
        checked,
        failureCount: failures.length,
        failures: failures.slice(0, opts.maxFailuresToReport),
      };
    },
    { minNormalRatio, minLargeRatio, maxFailuresToReport, containerSelector }
  );

  assert.equal(
    result.failureCount,
    0,
    `Contrast failures (${result.failureCount}/${result.checked} checked): ${JSON.stringify(result.failures, null, 2)}`
  );

  return result;
}

export async function assertNoHorizontalOverflow(page, tolerancePx = 1) {
  const result = await page.eval((tol) => {
    const innerWidth = window.innerWidth;
    const docScrollWidth = document.documentElement.scrollWidth;
    const bodyScrollWidth = document.body ? document.body.scrollWidth : 0;
    const maxScroll = Math.max(docScrollWidth, bodyScrollWidth);

    const offenders = [];
    if (maxScroll > innerWidth + tol) {
      const all = Array.from(document.querySelectorAll('body *')).slice(0, 1200);
      for (const el of all) {
        const cs = window.getComputedStyle(el);
        if (cs.display === 'none' || cs.visibility === 'hidden') continue;
        const r = el.getBoundingClientRect();
        if (r.width <= 0 || r.height <= 0) continue;
        if (r.right > innerWidth + tol || r.left < -tol) {
          offenders.push({
            tag: el.tagName.toLowerCase(),
            id: el.id || undefined,
            left: Math.round(r.left),
            right: Math.round(r.right),
            width: Math.round(r.width),
            text: (el.textContent || '').trim().slice(0, 40),
          });
          if (offenders.length >= 8) break;
        }
      }
    }

    return {
      innerWidth,
      docScrollWidth,
      bodyScrollWidth,
      maxScroll,
      offenders,
    };
  }, tolerancePx);

  assert.ok(
    result.maxScroll <= result.innerWidth + tolerancePx,
    `Horizontal overflow detected: scrollWidth=${result.maxScroll} > innerWidth=${result.innerWidth} + ${tolerancePx}. Offenders: ${JSON.stringify(result.offenders)}`
  );

  return result;
}

export async function assertNoOverlapsAndInViewport(page, selectors = []) {
  const result = await page.eval((selList) => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const items = [];

    const effectiveSelectors =
      Array.isArray(selList) && selList.length > 0
        ? selList
        : ['header', '[role="dialog"]', '[role="menu"]', '[aria-expanded="true"][aria-haspopup]'];

    for (const sel of effectiveSelectors) {
      const els = Array.from(document.querySelectorAll(sel));
      for (const el of els) {
        const cs = window.getComputedStyle(el);
        if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) < 0.05) {
          continue;
        }
        const r = el.getBoundingClientRect();
        if (r.width <= 0 || r.height <= 0) continue;
        items.push({
          el,
          selector: sel,
          tag: el.tagName.toLowerCase(),
          text: (el.textContent || '').trim().slice(0, 35),
          left: r.left,
          top: r.top,
          right: r.right,
          bottom: r.bottom,
          width: r.width,
          height: r.height,
        });
      }
    }

    const outOfViewport = [];
    for (const item of items) {
      if (item.left < -1 || item.right > vw + 1 || item.top < -1 || item.bottom > vh + 1) {
        const { el: _el, ...serializable } = item;
        outOfViewport.push({ ...serializable, vw, vh });
      }
    }

    const overlaps = [];
    for (let i = 0; i < items.length; i++) {
      for (let j = i + 1; j < items.length; j++) {
        const a = items[i];
        const b = items[j];
        if (a.el === b.el || a.el.contains(b.el) || b.el.contains(a.el)) continue;
        const ix = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
        const iy = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
        if (ix > 1 && iy > 1) {
          overlaps.push({
            a: `${a.selector} (${a.text})`,
            b: `${b.selector} (${b.text})`,
            overlapPx: { w: Math.round(ix), h: Math.round(iy), area: Math.round(ix * iy) },
          });
        }
      }
    }

    return { count: items.length, outOfViewport, overlaps };
  }, selectors);

  if (Array.isArray(selectors) && selectors.length > 0) {
    assert.ok(
      result.count > 0,
      `No visible elements matched selectors ${JSON.stringify(selectors)} in assertNoOverlapsAndInViewport`
    );
  }
  assert.equal(
    result.outOfViewport.length,
    0,
    `Elements clipped outside viewport: ${JSON.stringify(result.outOfViewport)}`
  );
  assert.equal(
    result.overlaps.length,
    0,
    `Overlapping UI elements detected: ${JSON.stringify(result.overlaps)}`
  );

  return result;
}

export async function assertDisabledButtonLegibility(
  page,
  containerSelector = 'body',
  { minOpacity = 0.45, minContrast = 2.5, requireAtLeastOne = false } = {}
) {
  const result = await page.eval(
    (opts) => {
      const canvas = document.createElement('canvas');
      canvas.width = 1;
      canvas.height = 1;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });

      function parseCssColor(raw) {
        if (!raw || raw === 'transparent' || raw === 'none') return { r: 0, g: 0, b: 0, a: 0 };
        const m = raw.match(
          /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/i
        );
        if (m) {
          let a = 1;
          if (m[4] !== undefined) {
            a = m[4].endsWith('%') ? parseFloat(m[4]) / 100 : parseFloat(m[4]);
          }
          return { r: Number(m[1]), g: Number(m[2]), b: Number(m[3]), a };
        }
        if (!ctx) return { r: 0, g: 0, b: 0, a: 0 };
        ctx.clearRect(0, 0, 1, 1);
        ctx.fillStyle = 'rgba(0,0,0,0)';
        ctx.fillStyle = raw;
        ctx.fillRect(0, 0, 1, 1);
        const d = ctx.getImageData(0, 0, 1, 1).data;
        return { r: d[0], g: d[1], b: d[2], a: d[3] / 255 };
      }

      function relLum({ r, g, b }) {
        const toLin = (c) => {
          const s = c / 255;
          return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
        };
        return 0.2126 * toLin(r) + 0.7152 * toLin(g) + 0.0722 * toLin(b);
      }

      function blendOver(fg, bg) {
        const a = fg.a ?? 1;
        return {
          r: fg.r * a + bg.r * (1 - a),
          g: fg.g * a + bg.g * (1 - a),
          b: fg.b * a + bg.b * (1 - a),
          a: 1,
        };
      }

      const rootFallback = { r: 255, g: 255, b: 255, a: 1 };

      function estimateGradientLayer(cs) {
        const bgImg = cs.backgroundImage || '';
        if (!bgImg.includes('gradient(')) return null;
        const nodeBgClip = cs.backgroundClip || cs.webkitBackgroundClip || '';
        if (nodeBgClip.includes('text')) return null;
        const maskImg = cs.maskImage || 'none';
        const webkitMaskImg = cs.webkitMaskImage || 'none';
        if (maskImg !== 'none' || webkitMaskImg !== 'none') return null;

        const tokens =
          bgImg.match(
            /\btransparent\b|(?:rgba?|hsla?|oklch|oklab|color)\([^)]+\)|#[0-9a-fA-F]{3,8}/gi
          ) || [];
        if (tokens.length === 0) return null;

        let sumA = 0;
        let sumR = 0;
        let sumG = 0;
        let sumB = 0;
        let count = 0;
        for (const tok of tokens) {
          const c = parseCssColor(tok);
          count++;
          if (c.a > 0) {
            sumA += c.a;
            sumR += c.r * c.a;
            sumG += c.g * c.a;
            sumB += c.b * c.a;
          }
        }
        if (count === 0 || sumA <= 0.01) return null;
        return {
          r: sumR / sumA,
          g: sumG / sumA,
          b: sumB / sumA,
          a: Math.min(1, sumA / count),
        };
      }

      const csCache = new Map();
      function getCs(node) {
        let cached = csCache.get(node);
        if (!cached) {
          cached = window.getComputedStyle(node);
          csCache.set(node, cached);
        }
        return cached;
      }

      const rectCache = new Map();
      function getRect(node) {
        let cached = rectCache.get(node);
        if (!cached) {
          cached = node.getBoundingClientRect();
          rectCache.set(node, cached);
        }
        return cached;
      }

      function resolveSiblingBackdrops(node, childNode, cx, cy) {
        if (!node || !childNode || !node.children || node.children.length < 2) return [];
        const nodeCs = getCs(node);
        const parentDisp = nodeCs.display || '';
        const isFlexOrGrid = parentDisp.includes('flex') || parentDisp.includes('grid');

        const childCs = getCs(childNode);
        const childZApplies = childCs.position !== 'static' || isFlexOrGrid;
        const childHasExplicitZ = childZApplies && childCs.zIndex !== 'auto';
        const childZ = childHasExplicitZ ? Number(childCs.zIndex) : 0;
        const childCreatesLayer6 =
          childCs.position !== 'static' ||
          childHasExplicitZ ||
          parseFloat(childCs.opacity || '1') < 1 ||
          (childCs.transform && childCs.transform !== 'none') ||
          (childCs.filter && childCs.filter !== 'none') ||
          (childCs.backdropFilter && childCs.backdropFilter !== 'none') ||
          childCs.isolation === 'isolate' ||
          (childCs.mixBlendMode && childCs.mixBlendMode !== 'normal');

        const children = Array.from(node.children);
        const childDomIndex = children.indexOf(childNode);
        if (childDomIndex === -1) return [];

        const matched = [];
        for (let idx = 0; idx < children.length; idx++) {
          const sib = children[idx];
          if (sib === childNode) continue;

          const sibCs = getCs(sib);
          if (sibCs.position !== 'absolute' && sibCs.position !== 'fixed') continue;
          if (sibCs.display === 'none' || sibCs.visibility === 'hidden') continue;
          const sibOpacity = parseFloat(sibCs.opacity || '1');
          if (sibOpacity <= 0.01) continue;

          const sibRect = getRect(sib);
          if (sibRect.width <= 0 || sibRect.height <= 0) continue;
          if (cx < sibRect.left || cx > sibRect.right || cy < sibRect.top || cy > sibRect.bottom) {
            continue;
          }

          const sibZ = sibCs.zIndex === 'auto' ? 0 : Number(sibCs.zIndex);
          if (!Number.isFinite(sibZ)) continue;

          let behind = false;
          if (sibZ < 0) {
            if (!childHasExplicitZ || childZ >= 0) {
              behind = true;
            } else if (sibZ < childZ || (sibZ === childZ && idx < childDomIndex)) {
              behind = true;
            }
          } else if (childHasExplicitZ) {
            if (sibZ < childZ || (sibZ === childZ && idx < childDomIndex)) {
              behind = true;
            }
          } else if (sibZ === 0 && childCreatesLayer6 && idx < childDomIndex) {
            behind = true;
          }

          if (!behind) continue;

          const parsedBg = parseCssColor(sibCs.backgroundColor);
          const gradLayer = estimateGradientLayer(sibCs);
          const hasBgColor = parsedBg.a > 0.01;
          const hasGrad = Boolean(gradLayer && gradLayer.a > 0.01);
          if (!hasBgColor && !hasGrad) continue;

          matched.push({
            node: sib,
            sibZ,
            domIndex: idx,
            opacity: sibOpacity,
            parsedBg: hasBgColor ? parsedBg : null,
            gradLayer: hasGrad ? gradLayer : null,
          });
        }

        matched.sort((a, b) => (a.sibZ !== b.sibZ ? a.sibZ - b.sibZ : a.domIndex - b.domIndex));
        return matched;
      }

      function createsStackingContext(node) {
        if (node === document.documentElement) return true;
        const cs = getCs(node);
        if (cs.position === 'fixed' || cs.position === 'sticky') return true;
        const parent = node.parentElement;
        const parentDisp = parent ? getCs(parent).display || '' : '';
        const zApplies =
          cs.position !== 'static' || parentDisp.includes('flex') || parentDisp.includes('grid');
        if (zApplies && cs.zIndex !== 'auto') return true;
        if (parseFloat(cs.opacity || '1') < 1) return true;
        if (cs.transform && cs.transform !== 'none') return true;
        if (cs.filter && cs.filter !== 'none') return true;
        if (cs.backdropFilter && cs.backdropFilter !== 'none') return true;
        if (cs.isolation === 'isolate') return true;
        if (cs.mixBlendMode && cs.mixBlendMode !== 'normal') return true;
        if (cs.clipPath && cs.clipPath !== 'none') return true;
        if (
          (cs.maskImage && cs.maskImage !== 'none') ||
          (cs.webkitMaskImage && cs.webkitMaskImage !== 'none')
        ) {
          return true;
        }
        if (cs.contain && cs.contain !== 'none') {
          const containParts = cs.contain.split(/\s+/);
          if (
            containParts.some(
              (p) => p === 'layout' || p === 'paint' || p === 'strict' || p === 'content'
            )
          ) {
            return true;
          }
        }
        if (cs.willChange && cs.willChange !== 'auto') {
          const wcParts = cs.willChange.split(',').map((s) => s.trim().toLowerCase());
          if (
            wcParts.some(
              (p) =>
                p === 'transform' ||
                p === 'opacity' ||
                p === 'filter' ||
                p === 'backdrop-filter' ||
                p === 'clip-path' ||
                p === 'mask'
            )
          ) {
            return true;
          }
        }
        return false;
      }

      function resolveNegativeChildBackdrops(node, cx, cy) {
        if (!node || !node.children || node.children.length === 0) return [];
        const children = Array.from(node.children);
        const matched = [];
        for (let idx = 0; idx < children.length; idx++) {
          const sib = children[idx];
          const sibCs = getCs(sib);
          if (sibCs.position !== 'absolute' && sibCs.position !== 'fixed') continue;
          if (sibCs.display === 'none' || sibCs.visibility === 'hidden') continue;
          const sibOpacity = parseFloat(sibCs.opacity || '1');
          if (sibOpacity <= 0.01) continue;

          const sibRect = getRect(sib);
          if (sibRect.width <= 0 || sibRect.height <= 0) continue;
          if (cx < sibRect.left || cx > sibRect.right || cy < sibRect.top || cy > sibRect.bottom) {
            continue;
          }

          if (sibCs.zIndex === 'auto') continue;
          const sibZ = Number(sibCs.zIndex);
          if (!Number.isFinite(sibZ) || sibZ >= 0) continue;

          const parsedBg = parseCssColor(sibCs.backgroundColor);
          const gradLayer = estimateGradientLayer(sibCs);
          const hasBgColor = parsedBg.a > 0.01;
          const hasGrad = Boolean(gradLayer && gradLayer.a > 0.01);
          if (!hasBgColor && !hasGrad) continue;

          matched.push({
            node: sib,
            sibZ,
            domIndex: idx,
            opacity: sibOpacity,
            parsedBg: hasBgColor ? parsedBg : null,
            gradLayer: hasGrad ? gradLayer : null,
          });
        }
        matched.sort((a, b) => (a.sibZ !== b.sibZ ? a.sibZ - b.sibZ : a.domIndex - b.domIndex));
        return matched;
      }

      function sortBackdrops(a, b) {
        if (a.sibZ !== b.sibZ) return a.sibZ - b.sibZ;
        if (a.node && b.node && a.node !== b.node) {
          const pos = a.node.compareDocumentPosition(b.node);
          if (pos & Node.DOCUMENT_POSITION_FOLLOWING) return -1;
          if (pos & Node.DOCUMENT_POSITION_PRECEDING) return 1;
        }
        return a.domIndex - b.domIndex;
      }

      const root = document.querySelector(opts.containerSelector) || document.body;
      const disabledEls = Array.from(root.querySelectorAll('button:disabled, [aria-disabled="true"]'));
      const violations = [];
      let checked = 0;

      for (const el of disabledEls) {
        const r = getRect(el);
        if (r.width <= 0 || r.height <= 0) continue;
        const cs = getCs(el);
        if (cs.display === 'none' || cs.visibility === 'hidden') continue;

        const chain = [];
        let cur = el;
        while (cur && cur.nodeType === 1) {
          chain.unshift(cur);
          cur = cur.parentElement;
        }

        let ancestorHidden = false;
        let ancestorOpacity = 1;
        for (let idx = 0; idx < chain.length - 1; idx++) {
          const ancCs = getCs(chain[idx]);
          if (ancCs.display === 'none' || ancCs.visibility === 'hidden') {
            ancestorHidden = true;
            break;
          }
          ancestorOpacity *= parseFloat(ancCs.opacity || '1');
        }
        if (ancestorHidden || ancestorOpacity < 0.05) continue;

        checked++;
        const elOpacity = parseFloat(cs.opacity || '1');
        const effectiveOpacity = elOpacity * ancestorOpacity;
        if (effectiveOpacity < opts.minOpacity) {
          violations.push({
            reason: `opacity ${effectiveOpacity.toFixed(2)} < ${opts.minOpacity}`,
            text: (el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 40),
          });
          continue;
        }

        if (cs.cursor !== 'not-allowed' && cs.cursor !== 'default') {
          violations.push({
            reason: `disabled cursor "${cs.cursor}" should be not-allowed or default`,
            text: (el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 40),
          });
        }

        const cx = r.left + r.width / 2;
        const cy = r.top + r.height / 2;

        const nearestSc = new Array(chain.length);
        let currentSc = 0;
        for (let k = 0; k < chain.length; k++) {
          if (k === 0 || createsStackingContext(chain[k])) {
            currentSc = k;
          }
          nearestSc[k] = currentSc;
        }

        const negBucket = Array.from({ length: chain.length }, () => []);
        const posBucket = Array.from({ length: chain.length }, () => []);

        for (let i = 0; i < chain.length - 1; i++) {
          const sibBackdrops = resolveSiblingBackdrops(chain[i], chain[i + 1], cx, cy);
          for (const bd of sibBackdrops) {
            if (bd.sibZ < 0) {
              negBucket[nearestSc[i]].push(bd);
            } else {
              posBucket[i].push(bd);
            }
          }
        }

        const selfChildBackdrops = resolveNegativeChildBackdrops(el, cx, cy);
        if (selfChildBackdrops.length > 0) {
          const selfScIdx = nearestSc[chain.length - 1];
          for (const bd of selfChildBackdrops) {
            negBucket[selfScIdx].push(bd);
          }
        }

        let bg = rootFallback;
        const blendBackdrops = (list) => {
          for (const bd of list) {
            if (bd.parsedBg) {
              bg = blendOver({ ...bd.parsedBg, a: bd.parsedBg.a * bd.opacity }, bg);
            }
            if (bd.gradLayer) {
              bg = blendOver({ ...bd.gradLayer, a: bd.gradLayer.a * bd.opacity }, bg);
            }
          }
        };
        for (let i = 0; i < chain.length; i++) {
          const node = chain[i];
          const nodeCs = getCs(node);

          const parsedBg = parseCssColor(nodeCs.backgroundColor);
          if (parsedBg.a > 0.01) {
            bg = blendOver(parsedBg, bg);
          }
          const gradLayer = estimateGradientLayer(nodeCs);
          if (gradLayer && gradLayer.a > 0.01) {
            bg = blendOver(gradLayer, bg);
          }
          if (negBucket[i].length > 0) {
            negBucket[i].sort(sortBackdrops);
            blendBackdrops(negBucket[i]);
          }
          if (i < chain.length - 1 && posBucket[i].length > 0) {
            posBucket[i].sort(sortBackdrops);
            blendBackdrops(posBucket[i]);
          }
        }
        const fgRaw = parseCssColor(cs.color);
        const fg = blendOver({ ...fgRaw, a: fgRaw.a * effectiveOpacity }, bg);
        const l1 = relLum(fg);
        const l2 = relLum(bg);
        const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);

        if (ratio < opts.minContrast) {
          violations.push({
            reason: `contrast ${ratio.toFixed(2)} < ${opts.minContrast}`,
            text: (el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 40),
          });
        }
      }

      return { checked, violations };
    },
    { containerSelector, minOpacity, minContrast }
  );

  if (requireAtLeastOne) {
    assert.ok(result.checked > 0, `Expected at least one disabled button inside ${containerSelector}`);
  }
  assert.equal(
    result.violations.length,
    0,
    `Disabled button legibility violations: ${JSON.stringify(result.violations)}`
  );

  return result;
}

export async function assertInteractiveControlCursorAndResponse(
  page,
  selector,
  verifyFn,
  { timeoutMs = 5000, allowedCursors = null, key = null, modifiers = {}, requireInitialFalse = false } = {}
) {
  await page.waitFor(selector, { timeoutMs });

  const info = await page.eval((sel) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const cs = window.getComputedStyle(el);
    return {
      tag: el.tagName.toLowerCase(),
      type: el.getAttribute('type') || '',
      disabled: Boolean(el.disabled || el.getAttribute('aria-disabled') === 'true'),
      cursor: cs.cursor,
      pointerEvents: cs.pointerEvents,
    };
  }, selector);

  assert.ok(info, `Interactive control not found: ${selector}`);
  assert.equal(info.disabled, false, `Interactive control is unexpectedly disabled: ${selector}`);
  assert.notEqual(
    info.pointerEvents,
    'none',
    `Interactive control ${selector} has pointer-events: none`
  );

  const expectedCursors =
    allowedCursors ||
    (info.tag === 'input' && info.type === 'range' ? ['pointer', 'ew-resize', 'grab'] : ['pointer']);

  assert.ok(
    expectedCursors.includes(info.cursor),
    `Interactive control ${selector} has cursor "${info.cursor}", expected one of ${expectedCursors.join(', ')}`
  );

  if (requireInitialFalse) {
    const initial = await verifyFn(page);
    assert.ok(
      !initial,
      `Interactive control ${selector} already satisfied verifyFn before interaction: ${JSON.stringify(initial)}`
    );
  }

  if (key) {
    await page.pressKey(key, modifiers);
  } else {
    await page.click(selector, { timeoutMs });
  }

  const deadline = Date.now() + timeoutMs;
  let delta = null;
  while (Date.now() < deadline) {
    delta = await verifyFn(page);
    if (delta) return { cursor: info.cursor, delta };
    await new Promise((r) => setTimeout(r, 100));
  }

  throw new Error(
    `Interactive control ${selector} did not produce expected UI response within ${timeoutMs}ms`
  );
}

export async function assertReducedMotionAndPerfGuards(page, route = '/', { restore = true } = {}) {
  let result;
  await page.emulateReducedMotion(true);
  try {
    await new Promise((r) => setTimeout(r, 120));

    result = await page.eval((currentRoute) => {
      const mediaMatches = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const scrollHeight = document.documentElement.scrollHeight;

      const decorativeSelectors = [
        '.marquee-content',
        '.animate-ghost-float',
        '.animate-border-spin',
        '.animate-disk-spin',
        '.gp-blob',
        '.gp-marquee',
        '.accretion-disk',
        '.gb-beam',
        '.gb-iridescent-beam',
        '.gb-float-y',
        '.gb-float-y-delayed',
        '.chrome-sheen',
        '.status-dot',
        '.shimmer-pill',
        '.shimmer-border',
      ];
      const stillAnimated = [];
      for (const sel of decorativeSelectors) {
        const els = Array.from(document.querySelectorAll(sel));
        for (const el of els) {
          const cs = window.getComputedStyle(el);
          if (cs.display === 'none') continue;
          const targets = [
            ['', cs],
            ['::before', window.getComputedStyle(el, '::before')],
            ['::after', window.getComputedStyle(el, '::after')],
          ];
          for (const [pseudo, st] of targets) {
            if (!st || st.display === 'none') continue;
            if (pseudo && (!st.content || st.content === 'none')) continue;
            const dur = parseFloat(st.animationDuration || '0');
            if (
              st.animationName &&
              st.animationName !== 'none' &&
              dur > 0.01 &&
              st.animationPlayState !== 'paused'
            ) {
              stillAnimated.push({
                selector: `${sel}${pseudo}`,
                animationName: st.animationName,
                animationDuration: st.animationDuration,
              });
            }
          }
        }
      }

      const isInterview = currentRoute.startsWith('/interview');
      const isCompanion = currentRoute.startsWith('/companion');
      const hasCopilotHudAttr = Boolean(document.querySelector('[data-copilot-hud="true"]'));
      const floatThemeEl = document.querySelector('.sg-float-theme');
      const floatThemeVisible = floatThemeEl
        ? window.getComputedStyle(floatThemeEl).display !== 'none'
        : false;
      const progressEl = document.querySelector('.gp-progress');

      return {
        mediaMatches,
        scrollHeight,
        stillAnimated,
        isInterview,
        isCompanion,
        hasCopilotHudAttr,
        floatThemeVisible,
        hasProgressEl: Boolean(progressEl),
      };
    }, route);
  } finally {
    if (restore) {
      await page.emulateReducedMotion(false).catch(() => {});
    }
  }

  assert.equal(result.mediaMatches, true, 'prefers-reduced-motion media feature was not emulated');
  assert.ok(result.scrollHeight > 0, 'Page collapsed to zero height under reduced motion');
  assert.equal(
    result.stillAnimated.length,
    0,
    `Decorative animations still active under prefers-reduced-motion: ${JSON.stringify(result.stillAnimated)}`
  );

  if (result.isInterview) {
    assert.equal(
      result.hasCopilotHudAttr,
      true,
      `Expected [data-copilot-hud="true"] on ${route}`
    );
  }
  if (result.isInterview || result.isCompanion) {
    assert.equal(
      result.floatThemeVisible,
      false,
      `.sg-float-theme must not be visible on copilot performance route ${route}`
    );
    assert.equal(
      result.hasProgressEl,
      false,
      `.gp-progress must not be mounted on copilot performance route ${route}`
    );
  }

  return result;
}
