/*!
 * Advanced Blogger Detection — Spec Table Only
 * Extracts product specs (ukuran, kapasitas duduk, bahan, dll) primarily
 * from the post's own H1 + body content, with JSON-LD as a fallback, and
 * renders a single specification table. No images, no gallery, no
 * auto-generated description — table only.
 * Single-file, dependency-free, one-time initialization.
 */
(function () {
  'use strict';

  if (window.__ABD_INIT__) return;
  window.__ABD_INIT__ = true;

  /* =========================================================
     CONFIG
  ========================================================= */
  var CONFIG = {
    articleSelectors: ['.post-body', '.article', '.entry-content'],
    labelSelectors: [
      '.post-labels a', '.labels a', '.post-tags a',
      'a[rel="tag"]', '.entry-tags a', '.label a'
    ],
    materialLabels: ['Trembesi', 'Jati', 'Mahoni'],
    rootClass: 'abd-root'
  };

  /* =========================================================
     GENERIC UTILITIES
  ========================================================= */
  function toArray(v) { return v == null ? [] : (Array.isArray(v) ? v : [v]); }
  function safeParseJSON(text) { try { return JSON.parse(text); } catch (e) { return null; } }
  function textOf(node) { return node && node.textContent ? node.textContent.trim() : ''; }

  function uniq(arr) {
    var seen = Object.create(null), out = [];
    for (var i = 0; i < arr.length; i++) {
      var k = arr[i];
      if (!seen[k]) { seen[k] = true; out.push(k); }
    }
    return out;
  }

  function firstNonEmpty() {
    for (var i = 0; i < arguments.length; i++) {
      var v = arguments[i];
      if (v !== undefined && v !== null && String(v).trim() !== '') return v;
    }
    return '';
  }

  function escapeHTML(str) {
    return String(str == null ? '' : str).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function debounce(fn, wait) {
    var t = null;
    return function () {
      var ctx = this, args = arguments;
      clearTimeout(t);
      t = setTimeout(function () { fn.apply(ctx, args); }, wait);
    };
  }

  /* =========================================================
     JSON-LD PARSER (cached, single pass) — used only as a fallback
     source for specs when the post content doesn't state them.
  ========================================================= */
  var SchemaCache = { buckets: null };

  function flattenSchemaNode(node, out) {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      for (var i = 0; i < node.length; i++) flattenSchemaNode(node[i], out);
      return;
    }
    if (Array.isArray(node['@graph'])) flattenSchemaNode(node['@graph'], out);
    if (toArray(node['@type']).length) out.push(node);
  }

  function typeMatches(node, typeName) {
    return toArray(node['@type']).some(function (t) {
      return String(t).toLowerCase() === typeName.toLowerCase();
    });
  }

  function parseSchema() {
    if (SchemaCache.buckets) return SchemaCache.buckets; // cache hit, no re-parsing

    var scripts = document.querySelectorAll('script[type="application/ld+json"]');
    var flat = [];
    scripts.forEach(function (s) {
      var data = safeParseJSON(textOf(s));
      if (data) flattenSchemaNode(data, flat);
    });

    var buckets = { products: [] };
    flat.forEach(function (node) {
      if (typeMatches(node, 'Product')) buckets.products.push(node);
    });

    SchemaCache.buckets = buckets;
    return buckets;
  }

  /* =========================================================
     BLOGGER LABEL DETECTION (material fallback only)
  ========================================================= */
  function detectMaterialLabel() {
    var found = [];
    CONFIG.labelSelectors.forEach(function (sel) {
      document.querySelectorAll(sel).forEach(function (a) {
        var t = textOf(a);
        if (t) found.push(t);
      });
    });
    found = uniq(found);
    var hit = found.filter(function (l) {
      return CONFIG.materialLabels.some(function (m) { return m.toLowerCase() === l.toLowerCase(); });
    })[0];
    return hit || '';
  }

  /* =========================================================
     PAGE FALLBACK: H1 (used both as a name label and as spec-scan input)
  ========================================================= */
  function getH1Text() {
    var h1 = document.querySelector('h1');
    return h1 ? textOf(h1) : '';
  }

  /* =========================================================
     SPECIFICATION EXTRACTION (ukuran, kapasitas duduk, dll)
     Primary source: the post's own H1 + body text (.post-body / .article /
     .entry-content) — first explicit "Label: value" lines (e.g. "Ukuran:
     200 x 90 x 75 cm"), then loose prose in that same content (e.g. "cocok
     untuk 6 orang"). JSON-LD Product.additionalProperty / width/height/depth
     are used only as a secondary fallback when the post content itself
     doesn't state a given spec.
  ========================================================= */
  var SPEC_LABEL_MAP = {
    'ukuran': 'Ukuran', 'dimensi': 'Ukuran', 'size': 'Ukuran',
    'kapasitas': 'Kapasitas Duduk', 'kapasitas duduk': 'Kapasitas Duduk',
    'jumlah dudukan': 'Kapasitas Duduk', 'seating capacity': 'Kapasitas Duduk',
    'bahan': 'Bahan', 'material': 'Bahan',
    'warna': 'Warna', 'color': 'Warna', 'colour': 'Warna',
    'finishing': 'Finishing', 'finish': 'Finishing',
    'berat': 'Berat', 'weight': 'Berat',
    'sku': 'SKU', 'mpn': 'MPN'
  };

  // Matches lines like "Ukuran: 200 x 90 x 75 cm" or "Kapasitas - 6 Orang"
  // written directly in the post body (paragraphs, list items, <br> lines).
  var SPEC_LINE_RE = /^(ukuran|dimensi|size|kapasitas(?:\s*duduk)?|jumlah\s*dudukan|bahan|material|warna|colou?r|finishing|finish|berat|weight|sku|mpn)\s*[:\-–]\s*(.+)$/i;

  function normalizeSpecLabel(label) {
    var key = String(label || '').trim().toLowerCase();
    return SPEC_LABEL_MAP[key] || (label ? String(label).trim() : '');
  }

  function quantitativeValueToText(v) {
    if (v == null) return '';
    if (typeof v !== 'object') return String(v).trim();
    var amount = firstNonEmpty(v.value, v.name);
    var unit = v.unitText || '';
    return String(amount).trim() + (unit ? ' ' + unit : '');
  }

  // Reads the H1 plus the visible text of the article containers, split
  // into individual lines (paragraphs / list items act as natural line
  // breaks via innerText). This is what the "Label: value" scanner runs on.
  function collectContentLines(h1Text) {
    var lines = [];
    if (h1Text) lines.push(h1Text);

    CONFIG.articleSelectors.forEach(function (sel) {
      document.querySelectorAll(sel).forEach(function (container) {
        var text = container.innerText || container.textContent || '';
        text.split(/\r?\n/).forEach(function (line) {
          line = line.trim();
          if (line) lines.push(line);
        });
      });
    });

    return lines;
  }

  // Highest-priority source: explicit "Label: value" lines in the post itself.
  function specsFromContentLines(lines) {
    var out = [];
    lines.forEach(function (line) {
      var m = SPEC_LINE_RE.exec(line);
      if (!m) return;
      var label = normalizeSpecLabel(m[1]);
      var value = m[2].trim().replace(/[.;]+$/, '');
      if (label && value) out.push({ label: label, value: value });
    });
    return out;
  }

  // Second-priority source: loose prose in the same H1/body content, for
  // posts that describe specs in a sentence rather than a labeled line —
  // e.g. "meja ini cocok untuk 4-6 orang" or "berukuran 200 x 90 x 75 cm".
  function specsFromProse(text) {
    var out = [];
    if (!text) return out;

    var capacityMatch = /(\d+)\s*(?:-\s*(\d+)\s*)?(orang|kursi|dudukan|seat(?:er|ing)?)/i.exec(text);
    if (capacityMatch) {
      var range = capacityMatch[2] ? (capacityMatch[1] + '-' + capacityMatch[2]) : capacityMatch[1];
      out.push({ label: 'Kapasitas Duduk', value: range + ' Orang' });
    }

    var dimsMatch = /(\d+(?:[.,]\d+)?)\s*(?:cm)?\s*x\s*(\d+(?:[.,]\d+)?)\s*(?:cm)?\s*(?:x\s*(\d+(?:[.,]\d+)?))?\s*cm/i.exec(text);
    if (dimsMatch) {
      var dims = [dimsMatch[1], dimsMatch[2], dimsMatch[3]].filter(Boolean).join(' x ');
      out.push({ label: 'Ukuran', value: dims + ' cm' });
    }

    return out;
  }

  // Fallback source: schema.org PropertyValue entries on the Product node.
  function specsFromAdditionalProperty(product) {
    return toArray(product && product.additionalProperty)
      .filter(function (p) { return p && p.name; })
      .map(function (p) {
        return { label: normalizeSpecLabel(p.name), value: quantitativeValueToText(p.value) };
      })
      .filter(function (s) { return s.label && s.value; });
  }

  // Last-resort fallback: schema.org width/height/depth (QuantitativeValue).
  function specsFromDimensions(product) {
    var out = [];
    ['width', 'height', 'depth'].forEach(function (dim) {
      var v = product && product[dim];
      if (!v) return;
      var text = quantitativeValueToText(v);
      if (text) out.push({ label: dim.charAt(0).toUpperCase() + dim.slice(1), value: text });
    });
    return out;
  }

  function dedupeSpecsByLabel(specs) {
    var seen = Object.create(null);
    var out = [];
    specs.forEach(function (s) {
      var key = s.label.toLowerCase();
      if (seen[key]) return;
      seen[key] = true;
      out.push(s);
    });
    return out;
  }

  function extractSpecs(product, contentLines, materialLabel) {
    var joinedContent = contentLines.join(' ');

    var specs = []
      .concat(specsFromContentLines(contentLines))   // 1. explicit "Label: value" lines in H1/post body
      .concat(specsFromProse(joinedContent))          // 2. loose prose in that same content
      .concat(specsFromAdditionalProperty(product))   // 3. JSON-LD PropertyValue, if present
      .concat(specsFromDimensions(product));          // 4. JSON-LD width/height/depth, last resort

    // Fold in fields already resolved elsewhere (material/color/sku/mpn from
    // schema, plus the Blogger material label) as a final fallback.
    var directFields = [
      ['Bahan', firstNonEmpty(product && product.material, materialLabel)],
      ['Warna', product && product.color],
      ['SKU', product && product.sku],
      ['MPN', product && product.mpn]
    ];
    directFields.forEach(function (pair) {
      if (pair[1]) specs.push({ label: pair[0], value: pair[1] });
    });

    return dedupeSpecsByLabel(specs);
  }

  /* =========================================================
     STYLE INJECTION (table only, injected once)
  ========================================================= */
  function injectStyles() {
    if (document.getElementById('abd-styles')) return;
    var css = '' +
      ':root{' +
      '--abd-ink:#2b231c;--abd-ink-soft:#6b5f52;--abd-brass:#a9793d;' +
      '--abd-line:#e4d8c4;--abd-panel:#ffffff;' +
      '--abd-font-display:Georgia,"Iowan Old Style","Times New Roman",serif;' +
      '--abd-font-body:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;' +
      '}' +
      '.abd-root{margin:1.5rem 0;font-family:var(--abd-font-body);color:var(--abd-ink);' +
      'box-sizing:border-box;}' +
      '.abd-root *{box-sizing:border-box;}' +
      '.abd-spec-table{width:100%;border-collapse:collapse;font-size:.92rem;' +
      'border:1px solid var(--abd-line);background:var(--abd-panel);}' +
      '.abd-spec-table caption{text-align:left;caption-side:top;font-family:var(--abd-font-display);' +
      'font-weight:600;font-size:1.05rem;color:var(--abd-ink);padding:.9rem 1rem .6rem;}' +
      '.abd-spec-table tr{border-top:1px solid var(--abd-line);}' +
      '.abd-spec-table tr:first-child{border-top:0;}' +
      '.abd-spec-table th,.abd-spec-table td{padding:.6rem 1rem;text-align:left;font-weight:400;' +
      'vertical-align:top;}' +
      '.abd-spec-table th{width:38%;color:var(--abd-ink-soft);font-weight:500;' +
      'border-right:1px solid var(--abd-line);}' +
      '.abd-spec-table td{color:var(--abd-ink);}';

    var style = document.createElement('style');
    style.id = 'abd-styles';
    style.textContent = css;
    document.head.appendChild(style);
  }

  /* =========================================================
     RENDERING — table only
  ========================================================= */
  function renderSpecTable(title, specs) {
    if (!specs.length) return '';
    var rows = specs.map(function (s) {
      return '<tr><th scope="row">' + escapeHTML(s.label) + '</th><td>' + escapeHTML(s.value) + '</td></tr>';
    }).join('');
    return '' +
      '<table class="abd-spec-table">' +
      '<caption>' + escapeHTML(title || 'Spesifikasi') + '</caption>' +
      '<tbody>' + rows + '</tbody>' +
      '</table>';
  }

  function renderRoot(title, specs) {
    var root = document.getElementById('abd-app') || document.createElement('div');
    root.id = 'abd-app';
    root.className = CONFIG.rootClass;
    root.innerHTML = renderSpecTable(title, specs);
    return root;
  }

  function mountRoot(root) {
    if (root.isConnected) return; // already mounted, schema-sync just refreshes innerHTML
    var target = null;
    CONFIG.articleSelectors.some(function (sel) {
      target = document.querySelector(sel);
      return !!target;
    });
    if (target) {
      target.insertBefore(root, target.firstChild);
    } else {
      document.body.insertBefore(root, document.body.firstChild);
    }
  }

  /* =========================================================
     PIPELINE
  ========================================================= */
  function runPipeline() {
    var schema = parseSchema();
    var product = schema.products[0] || {};
    var h1 = getH1Text();
    var materialLabel = detectMaterialLabel();

    var contentLines = collectContentLines(h1);
    var specs = extractSpecs(product, contentLines, materialLabel);
    var title = firstNonEmpty(product.name, h1, document.title);

    injectStyles();
    var root = renderRoot(title, specs);
    mountRoot(root);

    return root;
  }

  /* =========================================================
     SCHEMA SYNCHRONIZATION
     Watches the JSON-LD <script> tags only (not the whole DOM) and
     re-renders the table in place when the Product schema changes.
  ========================================================= */
  function watchSchemaChanges() {
    var scripts = document.querySelectorAll('script[type="application/ld+json"]');
    if (!scripts.length) return;

    var refresh = debounce(function () {
      SchemaCache.buckets = null; // invalidate cache, force one re-parse
      runPipeline();
    }, 150);

    var observer = new MutationObserver(refresh);
    scripts.forEach(function (s) {
      observer.observe(s, { characterData: true, childList: true, subtree: true });
    });
  }

  /* =========================================================
     INIT (single entry point)
  ========================================================= */
  function init() {
    runPipeline();
    watchSchemaChanges();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();
