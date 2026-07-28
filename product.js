/*!
 * Advanced Blogger Detection
 * Auto-extracts product data (JSON-LD, Blogger labels, meta tags, images)
 * from a Blogger post and renders a hero / gallery / lightbox UI.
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
    knownLabels: [
      'Furniture Jepara', 'Meja Makan', 'Kursi Makan', 'Coffee Table',
      'Buffet', 'Kitchen Set', 'Console', 'Trembesi', 'Jati', 'Mahoni',
      'Industrial', 'Minimalis', 'Japandi', 'Luxury', 'Modern', 'Rustic'
    ],
    materialLabels: ['Trembesi', 'Jati', 'Mahoni'],
    styleLabels: ['Industrial', 'Minimalis', 'Japandi', 'Luxury', 'Modern', 'Rustic'],
    ignoreImagePatterns: [
      /emoji/i, /\/icons?\//i, /favicon/i, /logo/i, /sprite/i,
      /pixel\.(gif|png)/i, /track(ing)?/i, /analytics/i, /doubleclick/i,
      /googlesyndication/i, /\/ads?[-_./]/i, /gravatar/i, /\.svg(\?|$)/i
    ],
    smallSizeHints: ['s72', 's64', 's40', 's35', 's160', 'thumbnail', 'w72', 'w160'],
    largeSizeHints: ['s2048', 's1600', 's1200', 'w1600', 'w2048'],
    rootClass: 'abd-root'
  };

  /* =========================================================
     GENERIC UTILITIES
  ========================================================= */
  function toArray(v) { return v == null ? [] : (Array.isArray(v) ? v : [v]); }

  function safeParseJSON(text) {
    try { return JSON.parse(text); } catch (e) { return null; }
  }

  function textOf(node) { return node && node.textContent ? node.textContent.trim() : ''; }

  function uniq(arr) {
    var seen = Object.create(null), out = [];
    for (var i = 0; i < arr.length; i++) {
      var k = arr[i];
      if (!seen[k]) { seen[k] = true; out.push(k); }
    }
    return out;
  }

  function getMetaContent(selector) {
    var el = document.querySelector(selector);
    return el ? (el.getAttribute('content') || '').trim() : '';
  }

  function firstNonEmpty() {
    for (var i = 0; i < arguments.length; i++) {
      var v = arguments[i];
      if (v !== undefined && v !== null && String(v).trim() !== '') return v;
    }
    return '';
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
     JSON-LD PARSER (cached, single pass)
  ========================================================= */
  var SchemaCache = { raw: null, buckets: null };

  // Mutable, shared gallery state. Kept as a stable array reference so the
  // lightbox (initialized once) always reads the latest images after a
  // schema-sync re-render, without re-binding listeners or duplicating DOM.
  var GalleryState = { images: [] };

  function flattenSchemaNode(node, out) {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      for (var i = 0; i < node.length; i++) flattenSchemaNode(node[i], out);
      return;
    }
    if (Array.isArray(node['@graph'])) {
      flattenSchemaNode(node['@graph'], out);
    }
    var types = toArray(node['@type']);
    if (types.length) out.push(node);
  }

  function typeMatches(node, typeName) {
    var types = toArray(node['@type']).map(function (t) { return String(t).toLowerCase(); });
    return types.indexOf(typeName.toLowerCase()) !== -1;
  }

  function parseSchema() {
    if (SchemaCache.buckets) return SchemaCache.buckets; // cache hit, no re-parsing

    var scripts = document.querySelectorAll('script[type="application/ld+json"]');
    var flat = [];
    scripts.forEach(function (s) {
      var data = safeParseJSON(textOf(s));
      if (data) flattenSchemaNode(data, flat);
    });

    var buckets = {
      products: [], organizations: [], brands: [], breadcrumbs: [],
      images: [], websites: [], webpages: [], offers: [],
      ratings: [], reviews: [], faqs: [], nodes: flat
    };

    flat.forEach(function (node) {
      if (typeMatches(node, 'Product')) buckets.products.push(node);
      if (typeMatches(node, 'Organization')) buckets.organizations.push(node);
      if (typeMatches(node, 'Brand')) buckets.brands.push(node);
      if (typeMatches(node, 'BreadcrumbList')) buckets.breadcrumbs.push(node);
      if (typeMatches(node, 'ImageObject')) buckets.images.push(node);
      if (typeMatches(node, 'WebSite')) buckets.websites.push(node);
      if (typeMatches(node, 'WebPage')) buckets.webpages.push(node);
      if (typeMatches(node, 'Offer')) buckets.offers.push(node);
      if (typeMatches(node, 'AggregateRating')) buckets.ratings.push(node);
      if (typeMatches(node, 'Review')) buckets.reviews.push(node);
      if (typeMatches(node, 'FAQPage')) buckets.faqs.push(node);
    });

    SchemaCache.buckets = buckets;
    return buckets;
  }

  /* =========================================================
     BLOGGER LABEL DETECTION
  ========================================================= */
  function detectLabels() {
    var found = [];
    CONFIG.labelSelectors.forEach(function (sel) {
      document.querySelectorAll(sel).forEach(function (a) {
        var t = textOf(a);
        if (t) found.push(t);
      });
    });
    found = uniq(found);

    var known = found.filter(function (label) {
      return CONFIG.knownLabels.some(function (k) {
        return k.toLowerCase() === label.toLowerCase();
      });
    });

    return {
      all: found,
      known: known.length ? known : found,
      material: found.filter(function (l) {
        return CONFIG.materialLabels.some(function (m) { return m.toLowerCase() === l.toLowerCase(); });
      })[0] || '',
      style: found.filter(function (l) {
        return CONFIG.styleLabels.some(function (m) { return m.toLowerCase() === l.toLowerCase(); });
      })
    };
  }

  /* =========================================================
     BREADCRUMB EXTRACTION
  ========================================================= */
  function extractBreadcrumbTrail(breadcrumbSchemas) {
    if (!breadcrumbSchemas.length) return [];
    var items = toArray(breadcrumbSchemas[0].itemListElement);
    var trail = items
      .slice()
      .sort(function (a, b) { return (a.position || 0) - (b.position || 0); })
      .map(function (it) {
        var name = it.name || (it.item && it.item.name) || '';
        var url = it.item && typeof it.item === 'object' ? it.item['@id'] : it.item;
        return { name: String(name).trim(), url: url || '' };
      })
      .filter(function (it) { return it.name; });
    return trail;
  }

  /* =========================================================
     META TAG EXTRACTION (Open Graph + Twitter Card)
  ========================================================= */
  function extractOpenGraph() {
    return {
      title: getMetaContent('meta[property="og:title"]'),
      description: getMetaContent('meta[property="og:description"]'),
      image: getMetaContent('meta[property="og:image"]'),
      url: getMetaContent('meta[property="og:url"]'),
      priceAmount: getMetaContent('meta[property="product:price:amount"]') ||
        getMetaContent('meta[property="og:price:amount"]'),
      priceCurrency: getMetaContent('meta[property="product:price:currency"]') ||
        getMetaContent('meta[property="og:price:currency"]'),
      availability: getMetaContent('meta[property="product:availability"]'),
      brand: getMetaContent('meta[property="product:brand"]'),
      category: getMetaContent('meta[property="product:category"]')
    };
  }

  function extractTwitterCard() {
    return {
      title: getMetaContent('meta[name="twitter:title"]'),
      description: getMetaContent('meta[name="twitter:description"]'),
      image: getMetaContent('meta[name="twitter:image"]') ||
        getMetaContent('meta[name="twitter:image:src"]'),
      label1: getMetaContent('meta[name="twitter:label1"]'),
      data1: getMetaContent('meta[name="twitter:data1"]')
    };
  }

  /* =========================================================
     PAGE FALLBACKS: H1, <title>, meta description, canonical
  ========================================================= */
  function extractPageFallbacks() {
    var h1 = document.querySelector('h1');
    return {
      h1: h1 ? textOf(h1) : '',
      documentTitle: document.title || '',
      metaDescription: getMetaContent('meta[name="description"]'),
      canonical: (function () {
        var link = document.querySelector('link[rel="canonical"]');
        return link ? link.getAttribute('href') : (location.href || '');
      })()
    };
  }

  /* =========================================================
     PRODUCT DATA MERGE (priority-ordered, gap-filling)
  ========================================================= */
  function firstOffer(product) {
    var offers = toArray(product && product.offers);
    return offers.length ? offers[0] : null;
  }

  function buildProductData(schema, labels, breadcrumbTrail, og, twitter, fallbacks) {
    var product = schema.products[0] || {};
    var org = schema.organizations[0] || {};
    var offer = firstOffer(product) || schema.offers[0] || {};
    var rating = schema.ratings[0] || (product.aggregateRating || null);

    var brandNode = product.brand || org.name ? product.brand : null;
    var brandName = (brandNode && (brandNode.name || brandNode)) || org.name || og.brand || '';

    var categoryFromBreadcrumb = breadcrumbTrail.length
      ? breadcrumbTrail[breadcrumbTrail.length - 1].name
      : '';

    var data = {
      name: firstNonEmpty(
        product.name, og.title, twitter.title, fallbacks.h1, fallbacks.documentTitle
      ),
      brand: firstNonEmpty(brandName, 'Furniture Jepara'),
      manufacturer: firstNonEmpty(
        product.manufacturer && (product.manufacturer.name || product.manufacturer), org.name
      ),
      material: firstNonEmpty(product.material, labels.material),
      color: firstNonEmpty(product.color),
      size: firstNonEmpty(product.size),
      pattern: firstNonEmpty(product.pattern),
      sku: firstNonEmpty(product.sku),
      mpn: firstNonEmpty(product.mpn),
      category: firstNonEmpty(product.category, categoryFromBreadcrumb, labels.known[0]),
      keywords: firstNonEmpty(
        Array.isArray(product.keywords) ? product.keywords.join(', ') : product.keywords,
        labels.all.join(', ')
      ),
      description: firstNonEmpty(
        product.description, og.description, twitter.description, fallbacks.metaDescription
      ),
      price: firstNonEmpty(offer.price, og.priceAmount, twitter.data1),
      currency: firstNonEmpty(offer.priceCurrency, og.priceCurrency, 'IDR'),
      availability: firstNonEmpty(offer.availability, og.availability)
        .toString().replace(/^https?:\/\/schema\.org\//i, ''),
      leadTime: firstNonEmpty(
        offer.deliveryLeadTime && (offer.deliveryLeadTime.value || offer.deliveryLeadTime)
      ),
      shippingCountry: firstNonEmpty(
        offer.eligibleRegion && (offer.eligibleRegion.name || offer.eligibleRegion),
        offer.availableAtOrFrom && offer.availableAtOrFrom.address &&
          offer.availableAtOrFrom.address.addressCountry
      ),
      ratingValue: firstNonEmpty(rating && rating.ratingValue),
      reviewCount: firstNonEmpty(rating && (rating.reviewCount || rating.ratingCount)),
      canonicalUrl: firstNonEmpty(og.url, fallbacks.canonical),
      styleLabels: labels.style,
      breadcrumb: breadcrumbTrail
    };

    data.contentLines = collectContentLines(fallbacks.h1);
    data.specs = extractSpecs(product, data, data.contentLines);
    data.autoDescription = generateAutoDescription(data, data.specs);

    return data;
  }

  /* =========================================================
     SPECIFICATION EXTRACTION (ukuran, kapasitas duduk, dll)
     Primary source: the post's own H1 + body text (.post-body / .article /
     .entry-content) — first explicit "Label: value" lines (e.g. "Ukuran:
     200 x 90 x 75 cm"), then loose prose patterns in that same content
     (e.g. "cocok untuk 6 orang"). JSON-LD Product.additionalProperty and
     width/height/depth are used only as a secondary fallback when the post
     content itself doesn't state a given spec.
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

  // Fallback source: schema.org PropertyValue entries on the Product node,
  // used only for specs the post content didn't already state.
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

  function extractSpecs(product, productData, contentLines) {
    var joinedContent = contentLines.join(' ');

    var specs = []
      .concat(specsFromContentLines(contentLines))   // 1. explicit "Label: value" lines in H1/post body
      .concat(specsFromProse(joinedContent))          // 2. loose prose in that same content
      .concat(specsFromAdditionalProperty(product))   // 3. JSON-LD PropertyValue, if present
      .concat(specsFromDimensions(product));          // 4. JSON-LD width/height/depth, last resort

    // Fold in fields already resolved on productData (material/color/size/
    // sku/mpn) so the table stays complete even without an explicit line.
    var directFields = [
      ['Ukuran', productData.size],
      ['Bahan', productData.material],
      ['Warna', productData.color],
      ['SKU', productData.sku],
      ['MPN', productData.mpn]
    ];
    directFields.forEach(function (pair) {
      if (pair[1]) specs.push({ label: pair[0], value: pair[1] });
    });

    return dedupeSpecsByLabel(specs);
  }

  function findSpecValue(specs, label) {
    var hit = specs.filter(function (s) { return s.label.toLowerCase() === label.toLowerCase(); })[0];
    return hit ? hit.value : '';
  }

  // Short, template-based auto description woven from the resolved specs —
  // this is deliberately separate from any schema/OG description, and is
  // always generated so there is a compact, consistent summary sentence.
  function generateAutoDescription(productData, specs) {
    var ukuran = findSpecValue(specs, 'Ukuran');
    var kapasitas = findSpecValue(specs, 'Kapasitas Duduk');

    var lead = [];
    lead.push(productData.name || 'Produk ini');
    if (productData.material) lead.push('terbuat dari ' + productData.material.toLowerCase());
    if (ukuran) lead.push('berukuran ' + ukuran);
    var sentence1 = lead.join(' ') + '.';

    var tail = [];
    if (kapasitas) tail.push('cocok untuk ' + kapasitas.toLowerCase());
    if (productData.styleLabels.length) tail.push('bergaya ' + productData.styleLabels.join(', ').toLowerCase());
    if (productData.category) tail.push('kategori ' + productData.category.toLowerCase());
    var sentence2 = tail.length ? tail.join(', ') + '.' : '';

    return (sentence1 + ' ' + sentence2).trim();
  }

  /* =========================================================
     IMAGE DISCOVERY
  ========================================================= */
  function isIgnorableImage(src, alt, cls) {
    var s = src || '';
    if (CONFIG.ignoreImagePatterns.some(function (re) { return re.test(s); })) return true;
    if (/\bemoji\b/i.test(alt) || /\bicon\b/i.test(cls)) return true;
    return false;
  }

  function parseSrcset(srcset) {
    if (!srcset) return [];
    return srcset.split(',').map(function (part) {
      var bits = part.trim().split(/\s+/);
      return { url: bits[0], descriptor: bits[1] || '' };
    }).filter(function (c) { return c.url; });
  }

  // Selects the best EXISTING candidate url (never rewrites/constructs a URL).
  function chooseBestExistingSrc(imgEl) {
    var candidates = parseSrcset(imgEl.getAttribute('srcset') || imgEl.getAttribute('data-srcset'));
    var directSrc = imgEl.getAttribute('src') || imgEl.getAttribute('data-src') || '';
    if (directSrc) candidates.push({ url: directSrc, descriptor: '' });

    if (!candidates.length) return '';

    function sizeScore(c) {
      var hay = c.url + ' ' + c.descriptor;
      if (CONFIG.largeSizeHints.some(function (h) { return hay.indexOf(h) !== -1; })) return 3;
      if (CONFIG.smallSizeHints.some(function (h) { return hay.indexOf(h) !== -1; })) return 0;
      var wMatch = /(\d+)w$/.exec(c.descriptor);
      if (wMatch) return 1 + Math.min(parseInt(wMatch[1], 10) / 1000, 2);
      return 1;
    }

    candidates.sort(function (a, b) { return sizeScore(b) - sizeScore(a); });
    return candidates[0].url;
  }

  function scanArticleImages() {
    var containers = [];
    CONFIG.articleSelectors.forEach(function (sel) {
      document.querySelectorAll(sel).forEach(function (el) { containers.push(el); });
    });
    if (!containers.length) containers = [document.body];

    var seen = Object.create(null);
    var images = [];

    containers.forEach(function (container) {
      container.querySelectorAll('img').forEach(function (img) {
        var alt = img.getAttribute('alt') || '';
        var cls = img.className || '';
        var rawSrc = img.getAttribute('src') || img.getAttribute('data-src') || '';
        if (!rawSrc || isIgnorableImage(rawSrc, alt, cls)) return;

        var best = chooseBestExistingSrc(img);
        if (!best || seen[best]) return;
        seen[best] = true;

        images.push({
          src: best,
          srcset: img.getAttribute('srcset') || '',
          alt: alt,
          title: img.getAttribute('title') || '',
          width: img.getAttribute('width') || img.naturalWidth || '',
          height: img.getAttribute('height') || img.naturalHeight || '',
          loading: 'lazy'
        });
      });
    });

    return images;
  }

  function pickFeaturedImage(schema, images, og, twitter) {
    var ldImage = schema.products[0] && schema.products[0].image;
    var ldImageUrl = '';
    if (ldImage) {
      var first = toArray(ldImage)[0];
      ldImageUrl = typeof first === 'string' ? first : (first && first.url) || '';
    }
    if (!ldImageUrl && schema.images.length) {
      ldImageUrl = schema.images[0].url || schema.images[0].contentUrl || '';
    }
    return firstNonEmpty(
      ldImageUrl,
      og.image,
      twitter.image,
      images.length ? images[0].src : ''
    );
  }

  /* =========================================================
     AUTO ALT / CAPTION GENERATION
  ========================================================= */
  function ensureAltAndCaptions(images, productData) {
    var descriptorParts = [productData.name, productData.material, productData.category, productData.brand]
      .filter(Boolean);
    var autoAlt = descriptorParts.join(' ').trim() || 'Product photo';

    images.forEach(function (img) {
      if (!img.alt || !img.alt.trim()) img.alt = autoAlt;
      img.caption = productData.name || autoAlt;
    });
    return images;
  }

  /* =========================================================
     IMAGE-COUNT LAYOUT ANALYZER
  ========================================================= */
  function determineLayout(count) {
    if (count <= 1) return 'hero';
    if (count <= 4) return 'grid';
    return 'masonry';
  }

  /* =========================================================
     STYLE INJECTION (design system, injected once)
  ========================================================= */
  function injectStyles() {
    if (document.getElementById('abd-styles')) return;
    var css = '' +
      ':root{' +
      '--abd-bg:#faf6ee;--abd-panel:#ffffff;--abd-ink:#2b231c;--abd-ink-soft:#6b5f52;' +
      '--abd-wood:#6b4226;--abd-wood-dark:#3e2618;--abd-brass:#a9793d;' +
      '--abd-line:#e4d8c4;--abd-radius:2px;' +
      '--abd-font-display:Georgia,"Iowan Old Style","Times New Roman",serif;' +
      '--abd-font-body:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;' +
      '}' +
      '.abd-root{margin:2rem 0;color:var(--abd-ink);font-family:var(--abd-font-body);' +
      'line-height:1.5;box-sizing:border-box;}' +
      '.abd-root *{box-sizing:border-box;}' +
      '.abd-crumb{display:flex;flex-wrap:wrap;gap:.35em;font-size:.78rem;letter-spacing:.02em;' +
      'text-transform:uppercase;color:var(--abd-ink-soft);margin-bottom:.9rem;}' +
      '.abd-crumb a{color:var(--abd-ink-soft);text-decoration:none;border-bottom:1px solid transparent;}' +
      '.abd-crumb a:hover{border-color:var(--abd-brass);}' +
      '.abd-crumb .abd-sep{opacity:.5;}' +
      '.abd-grain{width:100%;height:14px;margin:1.1rem 0 1.4rem;opacity:.55;}' +
      '.abd-layout{display:grid;gap:1.25rem;}' +
      '.abd-layout--hero{grid-template-columns:1fr;}' +
      '.abd-layout--grid{grid-template-columns:repeat(2,1fr);}' +
      '.abd-layout--masonry{grid-template-columns:repeat(3,1fr);}' +
      '@media(max-width:640px){.abd-layout--grid,.abd-layout--masonry{grid-template-columns:repeat(2,1fr);}}' +
      '.abd-figure{position:relative;overflow:hidden;background:var(--abd-panel);' +
      'border:1px solid var(--abd-line);cursor:zoom-in;}' +
      '.abd-figure img{display:block;width:100%;height:100%;object-fit:cover;' +
      'transition:transform .5s ease;}' +
      '.abd-figure:hover img{transform:scale(1.035);}' +
      '.abd-layout--hero .abd-figure{aspect-ratio:16/10;}' +
      '.abd-layout--grid .abd-figure{aspect-ratio:1/1;}' +
      '.abd-layout--masonry .abd-figure{aspect-ratio:3/4;}' +
      '.abd-layout--masonry .abd-figure:first-child{grid-row:span 2;aspect-ratio:auto;}' +
      '.abd-panel{border:1px solid var(--abd-line);background:var(--abd-panel);' +
      'padding:1.5rem 1.6rem;margin-top:1.25rem;}' +
      '.abd-eyebrow{font-size:.72rem;letter-spacing:.14em;text-transform:uppercase;' +
      'color:var(--abd-brass);font-weight:600;margin:0 0 .4rem;}' +
      '.abd-name{font-family:var(--abd-font-display);font-weight:600;font-size:1.6rem;' +
      'line-height:1.25;margin:0 0 .5rem;color:var(--abd-wood-dark);}' +
      '.abd-desc{font-size:.95rem;color:var(--abd-ink-soft);margin:0 0 1rem;max-width:60ch;}' +
      '.abd-desc--auto{font-style:italic;color:var(--abd-ink);}' +
      '.abd-spec-table{width:100%;border-collapse:collapse;margin:0 0 1rem;font-size:.88rem;}' +
      '.abd-spec-table caption{text-align:left;margin-bottom:.5rem;}' +
      '.abd-spec-table tr{border-bottom:1px solid var(--abd-line);}' +
      '.abd-spec-table tr:last-child{border-bottom:0;}' +
      '.abd-spec-table th,.abd-spec-table td{padding:.5rem .2rem;text-align:left;font-weight:400;}' +
      '.abd-spec-table th{width:40%;color:var(--abd-ink-soft);font-weight:500;}' +
      '.abd-spec-table td{color:var(--abd-ink);}' +
      '.abd-meta{display:flex;flex-wrap:wrap;gap:.5rem;margin-bottom:1rem;}' +
      '.abd-chip{font-size:.74rem;padding:.28em .7em;border:1px solid var(--abd-line);' +
      'color:var(--abd-ink-soft);border-radius:999px;background:var(--abd-bg);}' +
      '.abd-price-row{display:flex;align-items:baseline;gap:.6rem;flex-wrap:wrap;' +
      'border-top:1px solid var(--abd-line);padding-top:.9rem;}' +
      '.abd-price{font-family:var(--abd-font-display);font-size:1.4rem;color:var(--abd-wood);}' +
      '.abd-avail{font-size:.78rem;text-transform:uppercase;letter-spacing:.05em;' +
      'color:var(--abd-ink-soft);}' +
      '.abd-lightbox{position:fixed;inset:0;background:rgba(20,15,10,.92);z-index:2147483000;' +
      'display:flex;align-items:center;justify-content:center;opacity:0;visibility:hidden;' +
      'transition:opacity .25s ease;touch-action:pan-y;}' +
      '.abd-lightbox.abd-open{opacity:1;visibility:visible;}' +
      '.abd-lightbox img{max-width:92vw;max-height:86vh;object-fit:contain;' +
      'box-shadow:0 20px 60px rgba(0,0,0,.5);}' +
      '.abd-lightbox figcaption{position:absolute;bottom:1.25rem;left:0;right:0;' +
      'text-align:center;color:#f2ece1;font-size:.85rem;letter-spacing:.02em;}' +
      '.abd-lb-btn{position:absolute;top:1.1rem;background:transparent;border:0;' +
      'color:#f2ece1;font-size:1.6rem;line-height:1;cursor:pointer;padding:.4rem .7rem;}' +
      '.abd-lb-close{right:1.1rem;}' +
      '.abd-lb-prev{left:1.1rem;top:50%;transform:translateY(-50%);font-size:2rem;}' +
      '.abd-lb-next{right:1.1rem;top:50%;transform:translateY(-50%);font-size:2rem;}' +
      '.abd-lb-prev:focus-visible,.abd-lb-next:focus-visible,.abd-lb-close:focus-visible{' +
      'outline:2px solid var(--abd-brass);outline-offset:2px;}' +
      '@media(prefers-reduced-motion:reduce){.abd-figure img,.abd-lightbox{transition:none;}}';

    var style = document.createElement('style');
    style.id = 'abd-styles';
    style.textContent = css;
    document.head.appendChild(style);
  }

  // Signature element: a thin hand-drawn "wood grain" line, used once as a
  // quiet divider between the gallery and the product panel.
  function grainDividerSVG() {
    return '<svg class="abd-grain" viewBox="0 0 600 14" preserveAspectRatio="none" ' +
      'xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' +
      '<path d="M0 7 C 60 2, 90 12, 150 7 S 240 1, 300 7 S 390 13, 450 7 S 540 2, 600 7" ' +
      'fill="none" stroke="#a9793d" stroke-width="1.4"/></svg>';
  }

  /* =========================================================
     RENDERING
  ========================================================= */
  function escapeHTML(str) {
    return String(str == null ? '' : str).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function renderBreadcrumb(trail) {
    if (!trail.length) return '';
    var parts = trail.map(function (item, i) {
      var label = escapeHTML(item.name);
      var node = item.url ? '<a href="' + escapeHTML(item.url) + '">' + label + '</a>' : '<span>' + label + '</span>';
      return i === 0 ? node : '<span class="abd-sep">/</span>' + node;
    });
    return '<nav class="abd-crumb" aria-label="Breadcrumb">' + parts.join('') + '</nav>';
  }

  function renderGallery(images, layout) {
    var figures = images.map(function (img, i) {
      return '<figure class="abd-figure" data-abd-index="' + i + '" tabindex="0" role="button" ' +
        'aria-label="Open image ' + (i + 1) + ' of ' + images.length + '">' +
        '<img src="' + escapeHTML(img.src) + '"' +
        (img.srcset ? ' srcset="' + escapeHTML(img.srcset) + '"' : '') +
        ' alt="' + escapeHTML(img.alt) + '" title="' + escapeHTML(img.title || img.caption) + '" ' +
        'loading="lazy" decoding="async"' +
        (img.width ? ' width="' + img.width + '"' : '') +
        (img.height ? ' height="' + img.height + '"' : '') + '>' +
        '</figure>';
    }).join('');
    return '<div class="abd-layout abd-layout--' + layout + '">' + figures + '</div>';
  }

  function renderSpecTable(specs) {
    if (!specs.length) return '';
    var rows = specs.map(function (s) {
      return '<tr><th scope="row">' + escapeHTML(s.label) + '</th><td>' + escapeHTML(s.value) + '</td></tr>';
    }).join('');
    return '' +
      '<table class="abd-spec-table">' +
      '<caption class="abd-eyebrow">Spesifikasi</caption>' +
      '<tbody>' + rows + '</tbody>' +
      '</table>';
  }

  function renderProductPanel(data) {
    var chips = [];
    if (data.material) chips.push(data.material);
    if (data.color) chips.push(data.color);
    if (data.size) chips.push(data.size);
    data.styleLabels.slice(0, 2).forEach(function (s) { chips.push(s); });

    var priceHTML = data.price
      ? '<span class="abd-price">' + escapeHTML(data.currency) + ' ' + escapeHTML(data.price) + '</span>'
      : '';
    var availHTML = data.availability
      ? '<span class="abd-avail">' + escapeHTML(data.availability) + '</span>'
      : '';

    return '' +
      '<div class="abd-panel">' +
      (data.category ? '<p class="abd-eyebrow">' + escapeHTML(data.category) + '</p>' : '') +
      '<h2 class="abd-name">' + escapeHTML(data.name || 'Product') + '</h2>' +
      (data.autoDescription ? '<p class="abd-desc abd-desc--auto">' + escapeHTML(data.autoDescription) + '</p>' : '') +
      (data.description && data.description !== data.autoDescription
        ? '<p class="abd-desc">' + escapeHTML(data.description) + '</p>'
        : '') +
      renderSpecTable(data.specs) +
      (chips.length
        ? '<div class="abd-meta">' + chips.map(function (c) {
            return '<span class="abd-chip">' + escapeHTML(c) + '</span>';
          }).join('') + '</div>'
        : '') +
      ((priceHTML || availHTML) ? '<div class="abd-price-row">' + priceHTML + availHTML + '</div>' : '') +
      '</div>';
  }

  function renderRoot(data, images, layout) {
    var root = document.getElementById('abd-app') || document.createElement('div');
    root.id = 'abd-app';
    root.className = CONFIG.rootClass;
    root.innerHTML =
      renderBreadcrumb(data.breadcrumb) +
      renderGallery(images, layout) +
      grainDividerSVG() +
      renderProductPanel(data);
    return root;
  }

  function mountRoot(root) {
    if (root.isConnected) return; // already mounted, schema-sync will just refresh innerHTML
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
     LIGHTBOX (no external library)
  ========================================================= */
  function initLightbox(root) {
    // Idempotent: build the lightbox DOM and bind listeners only once.
    // Subsequent calls (after a schema-sync re-render) just no-op here;
    // show()/open() always read live data from GalleryState.images.
    if (document.getElementById('abd-lightbox')) return;
    if (!GalleryState.images.length) return;

    var lb = document.createElement('div');
    lb.id = 'abd-lightbox';
    lb.className = 'abd-lightbox';
    lb.setAttribute('role', 'dialog');
    lb.setAttribute('aria-modal', 'true');
    lb.innerHTML =
      '<button type="button" class="abd-lb-btn abd-lb-close" aria-label="Close">&times;</button>' +
      '<button type="button" class="abd-lb-btn abd-lb-prev" aria-label="Previous image">&#8249;</button>' +
      '<img alt="">' +
      '<button type="button" class="abd-lb-btn abd-lb-next" aria-label="Next image">&#8250;</button>' +
      '<figcaption></figcaption>';
    document.body.appendChild(lb);

    var imgEl = lb.querySelector('img');
    var captionEl = lb.querySelector('figcaption');
    var btnClose = lb.querySelector('.abd-lb-close');
    var btnPrev = lb.querySelector('.abd-lb-prev');
    var btnNext = lb.querySelector('.abd-lb-next');
    var current = 0;
    var lastFocused = null;

    function show(index) {
      var images = GalleryState.images;
      if (!images.length) return;
      current = (index + images.length) % images.length;
      var img = images[current];
      imgEl.src = img.src;
      imgEl.alt = img.alt;
      captionEl.textContent = img.caption || img.alt || '';
      var multi = images.length > 1;
      btnPrev.style.display = multi ? '' : 'none';
      btnNext.style.display = multi ? '' : 'none';
    }

    function open(index) {
      lastFocused = document.activeElement;
      show(index);
      lb.classList.add('abd-open');
      btnClose.focus();
      document.addEventListener('keydown', onKeydown);
    }

    function close() {
      lb.classList.remove('abd-open');
      document.removeEventListener('keydown', onKeydown);
      if (lastFocused && lastFocused.focus) lastFocused.focus();
    }

    function onKeydown(e) {
      if (e.key === 'Escape') close();
      else if (e.key === 'ArrowRight') show(current + 1);
      else if (e.key === 'ArrowLeft') show(current - 1);
    }

    root.addEventListener('click', function (e) {
      var fig = e.target.closest && e.target.closest('.abd-figure');
      if (fig) open(parseInt(fig.getAttribute('data-abd-index'), 10) || 0);
    });
    root.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      var fig = e.target.closest && e.target.closest('.abd-figure');
      if (fig) {
        e.preventDefault();
        open(parseInt(fig.getAttribute('data-abd-index'), 10) || 0);
      }
    });

    btnClose.addEventListener('click', close);
    if (btnPrev) btnPrev.addEventListener('click', function () { show(current - 1); });
    if (btnNext) btnNext.addEventListener('click', function () { show(current + 1); });
    lb.addEventListener('click', function (e) { if (e.target === lb) close(); });

    // Swipe support (touch)
    var touchStartX = null;
    lb.addEventListener('touchstart', function (e) {
      touchStartX = e.changedTouches[0].clientX;
    }, { passive: true });
    lb.addEventListener('touchend', function (e) {
      if (touchStartX === null) return;
      var dx = e.changedTouches[0].clientX - touchStartX;
      if (Math.abs(dx) > 40) show(current + (dx < 0 ? 1 : -1));
      touchStartX = null;
    }, { passive: true });
  }

  /* =========================================================
     PIPELINE
  ========================================================= */
  function runPipeline() {
    var schema = parseSchema();
    var labels = detectLabels();
    var breadcrumbTrail = extractBreadcrumbTrail(schema.breadcrumbs);
    var og = extractOpenGraph();
    var twitter = extractTwitterCard();
    var fallbacks = extractPageFallbacks();

    var productData = buildProductData(schema, labels, breadcrumbTrail, og, twitter, fallbacks);
    var images = scanArticleImages();
    var featured = pickFeaturedImage(schema, images, og, twitter);

    if (featured && (!images.length || images[0].src !== featured)) {
      images.unshift({ src: featured, srcset: '', alt: '', title: '', width: '', height: '', loading: 'lazy' });
      images = images.filter(function (img, i, arr) {
        return arr.findIndex(function (o) { return o.src === img.src; }) === i;
      });
    }

    ensureAltAndCaptions(images, productData);
    var layout = determineLayout(images.length);

    // Update the shared reference in place (not reassigned) so the
    // already-bound lightbox always sees the current image set.
    GalleryState.images.length = 0;
    Array.prototype.push.apply(GalleryState.images, images);

    injectStyles();
    var root = renderRoot(productData, images, layout);
    mountRoot(root);
    initLightbox(root);

    return root;
  }

  /* =========================================================
     SCHEMA SYNCHRONIZATION
     Watches the JSON-LD <script> tags only (not the whole DOM) and
     re-renders the existing UI in place when the Product schema changes.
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
