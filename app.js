"use strict";
var C = window.RQ_CONFIG || {};
var SB_URL = C.SB_URL || "", SB_KEY = C.SB_KEY || "", BUCKET = "product-images", CACHE = "rq_cache_v2", LAST = "rq_last_order";
var CATS = [["الكل",""],["تيشيرتات",""],["بناطيل",""],["ترنجات",""],["جاكيتات",""],["أحذية",""],["إكسسوارات",""]];
var COL = ["#dfe7f5","#f5e6df","#e2f0e3","#efe3f5","#f5f0d9","#dcecef"];
var GOVS = ["القاهرة","الجيزة","الإسكندرية","الدقهلية","البحر الأحمر","البحيرة","الفيوم","الغربية","الإسماعيلية","المنوفية","المنيا","القليوبية","الوادي الجديد","السويس","الشرقية","أسوان","أسيوط","بني سويف","بورسعيد","دمياط","جنوب سيناء","كفر الشيخ","مطروح","الأقصر","قنا","شمال سيناء","سوهاج"];
var PATH_RE = /^[A-Za-z0-9\/_.-]{1,200}$/, UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, PHONE_RE = /^01[0125][0-9]{8}$/;
var IDLE_MS = 30 * 60 * 1000;
var ST_LABEL = { "new": "جديد", "done": "تم", "cancelled": "ملغي" };

function $(i) { return document.getElementById(i); }
function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
function delay(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
function imgUrl(path) { return (path && PATH_RE.test(path)) ? SB_URL + "/storage/v1/object/public/" + BUCKET + "/" + path : ""; }
function normPhone(s) {
  var d = String(s || "").replace(/\D/g, "");
  if (/^20\d{10}$/.test(d)) d = "0" + d.slice(2);
  return d;
}
function money(n) { return (Math.round(n * 100) / 100) + " ج.م"; }

/* ---------- state ---------- */
var D = { ann: "", t: "", s: "", bg: "", ship: 0, vf: "", products: [] };
var cat = "الكل", q = "", gen = "", lim = 24, cart = {}, eid = null, gal = [], newB = [], bgBlob = null;
var isAdmin = false, idleT = null, factorId = null, pollT = null, OR = [], ofilter = "all", lastOrder = null;
var sb = null;
try { if (/^https:\/\//.test(SB_URL) && window.supabase) sb = window.supabase.createClient(SB_URL, SB_KEY); } catch (e) { sb = null; }

/* ---------- data mapping / cache ---------- */
function clean(p) {
  return {
    id: String(p.id), n: String(p.n || ""), c: String(p.c || ""), g: p.g || "u",
    z: Array.isArray(p.z) ? p.z : [], k: Array.isArray(p.k) ? p.k : [],
    p: +p.p || 0, o: +p.o || 0, i: (p.i && PATH_RE.test(p.i)) ? p.i : "", so: +p.so || 0,
    sku: String(p.sku || "").toUpperCase().slice(0, 30), d: String(p.d || "").slice(0, 1500), im: (Array.isArray(p.im) ? p.im : []).filter(function (x) { return PATH_RE.test(x); }).slice(0, 8)
  };
}
function hu(u) { return /^https:\/\/[^\s]{3,300}$/.test(u || "") ? u : ""; }
function cleanSite(s) {
  s.fb = hu(s.fb); s.ig = hu(s.ig); s.tk = hu(s.tk); s.addr = String(s.addr || "").slice(0, 200);
  s.ship = Math.min(10000, Math.max(0, +s.ship || 0));
  s.vf = PHONE_RE.test(s.vf || "") ? s.vf : "";
  s.bg = (s.bg && PATH_RE.test(s.bg)) ? s.bg : "";
  return s;
}
function mapRows(rows, st) {
  return cleanSite({
    ann: (st && st.announcement) || "", t: (st && st.hero_title) || "", s: (st && st.hero_subtitle) || "",
    bg: st && st.hero_image_path, ship: st && st.shipping_fee, vf: st && st.vodafone_cash_number,
    fb: st && st.facebook_url, ig: st && st.instagram_url, tk: st && st.tiktok_url, addr: st && st.address,
    products: (rows || []).map(function (r) {
      return clean({ id: r.id, n: r.name, c: r.category, g: r.gender, z: r.sizes, k: r.colors, p: r.price, o: r.old_price, i: r.image_path, so: r.sort_order, d: r.description, im: r.images, sku: r.sku });
    })
  });
}
function saveCache() { try { localStorage.setItem(CACHE, JSON.stringify(D)); } catch (e) {} }
function loadCache() {
  try {
    var c = JSON.parse(localStorage.getItem(CACHE) || "null");
    if (c && Array.isArray(c.products) && c.products.length) { c.products = c.products.map(clean); return cleanSite(c); }
  } catch (e) {}
  return null;
}
function loadFallback() {
  var f = JSON.parse($("fallback").textContent);
  return cleanSite({ ann: f.ann || "", t: f.t, s: f.s, bg: "", ship: 0, vf: "", products: f.products.map(clean) });
}
async function load() {
  var ok = false;
  if (sb) {
    try {
      var a = await Promise.race([new Promise(function (_, rj) { setTimeout(function () { rj(new Error("timeout")); }, 7000); }), Promise.all([
        sb.from("products").select("*").order("sort_order", { ascending: true }).order("created_at", { ascending: false }),
        sb.from("site_settings").select("*").eq("id", 1).maybeSingle()
      ])]);
      if (a[0].error) throw a[0].error;
      if (a[1].error) throw a[1].error;
      D = mapRows(a[0].data, a[1].data);
      saveCache(); ok = true;
    } catch (e) {}
  }
  if (!ok) D = loadCache() || loadFallback();
  render(); cartRender(); if (isAdmin) arender();
}

/* ---------- storefront ---------- */
function find(id) { return D.products.filter(function (p) { return p.id == id; })[0]; }
var PH = '<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M32 14a5 5 0 1 1 5 5c-3 0-5 2-5 5v3M32 27 8 44h48z"/></svg>';
function icon() { return PH; }
function ox(p) {
  var h = "";
  if (p.z.length) h += '<select class="sz"><option value="">المقاس</option>' + p.z.map(function (x) { return "<option>" + esc(x) + "</option>"; }).join("") + "</select> ";
  if (p.k.length) h += '<select class="cl"><option value="">اللون</option>' + p.k.map(function (x) { return "<option>" + esc(x) + "</option>"; }).join("") + "</select>";
  return h + '<small class="perr err"></small>';
}
function render() {
  var h = "", tot = 0;
  D.products.forEach(function (p, i) {
    if ((cat != "الكل" && p.c != cat) || (q && p.n.indexOf(q) < 0 && p.sku.indexOf(q.toUpperCase()) < 0) || (gen && p.g != "u" && p.g != gen)) return;
    if (++tot > lim) return;
    var off = p.o > p.p, u = imgUrl(p.i);
    h += '<div class="p" data-id="' + esc(p.id) + '"><div class="img" data-o="' + esc(p.id) + '" style="background:' + COL[i % 6] + '">' +
      (off ? '<span class="bdg">-' + Math.round((1 - p.p / p.o) * 100) + "%</span>" : "") +
      (u ? '<img src="' + esc(u) + '" alt="" loading="lazy">' : '<span>' + icon(p.c) + "</span>") +
      "</div><h3 data-o=\"" + esc(p.id) + "\">" + esc(p.n) + "</h3>" +
      (p.g && p.g != "u" ? '<div class="tag">' + (p.g == "m" ? "رجالي" : "حريمي") + "</div>" : "") +
      '<div class="price">' + p.p + " ج.م" + (off ? " <s>" + p.o + "</s>" : "") + "</div>" + ox(p) +
      '<button class="add" data-a="' + esc(p.id) + '">أضف للسلة</button>' +
      '<button class="buy" data-b="' + esc(p.id) + '">اشترِ الآن</button></div>';
  });
  $("grid").innerHTML = (h || '<div class="empty">لا توجد نتائج</div>') + (tot > lim ? '<div style="grid-column:1/-1;text-align:center"><button class="sm" data-more="1">عرض المزيد (' + (tot - lim) + ")</button></div>" : "");
  $("ttl").textContent = cat == "الكل" ? "كل المنتجات" : cat;
  $("nav").innerHTML = CATS.map(function (c) { return '<button class="' + (c[0] == cat ? "on" : "") + '" data-c="' + esc(c[0]) + '">' + esc(c[0]) + "</button>"; }).join("");
  $("gn").innerHTML = [["x", "الكل"], ["m", "رجالي"], ["f", "حريمي"]].map(function (g) { return '<button class="' + ((g[0] == "x" ? "" : g[0]) == gen ? "on" : "") + '" data-g="' + g[0] + '">' + g[1] + "</button>"; }).join("");
  var bgu = imgUrl(D.bg) || "hero.jpg";
  $("hero").style.backgroundImage = 'linear-gradient(rgba(23,43,58,.62),rgba(23,43,58,.78)),url("' + bgu + '")';
  $("ann").textContent = D.ann || ""; $("ann").hidden = !D.ann;
  $("heroT").textContent = D.t; $("heroP").textContent = D.s;
  $("rdv").hidden = !D.vf;
  [["fbk", "fb", "FACEBOOK"], ["ins", "ig", "INSTAGRAM"], ["tkt", "tk", "TIKTOK"]].forEach(function (s) {
    var u = hu(D[s[1]] || C[s[2]]); $(s[0]).hidden = !u; if (u) $(s[0]).href = u;
  });
  var ad = D.addr || C.ADDRESS || ""; $("fad").textContent = ad; $("fad").hidden = !ad;
}
function cartLines() {
  var out = [];
  for (var k in cart) {
    var a = k.split("|"), p = find(a[0]);
    if (!p) { delete cart[k]; continue; }
    out.push({ key: k, p: p, size: a[1] || "", color: a[2] || "", q: cart[k] });
  }
  return out;
}
function cartRender() {
  var h = "", t = 0, c = 0;
  cartLines().forEach(function (l) {
    var ot = [l.size, l.color].filter(Boolean).join(" — ");
    t += l.p.p * l.q; c += l.q;
    h += '<div class="it"><span>' + esc(l.p.n) + "<br><small>" + esc(ot) + (ot ? " · " : "") + l.p.p + ' ج.م</small></span><span><button data-m="' + esc(l.key) + '">−</button> ' + l.q + ' <button data-p="' + esc(l.key) + '">+</button></span></div>';
  });
  $("items").innerHTML = h || '<div class="empty">السلة فاضية</div>';
  $("tot").textContent = c ? "المجموع: " + money(t) : "";
  $("cogo").disabled = !c;
  $("cn").textContent = c;
}
function pick(card) {
  var s = card.querySelector(".sz"), k = card.querySelector(".cl"), m = card.querySelector(".perr");
  m.className = "perr err";
  if (s && !s.value) { m.textContent = "اختر المقاس أولاً"; return null; }
  if (k && !k.value) { m.textContent = "اختر اللون أولاً"; return null; }
  m.textContent = ""; return [s ? s.value : "", k ? k.value : ""];
}
function addToCart(id, card) {
  var o = pick(card); if (o === null) return false;
  var key = id + "|" + o[0] + "|" + o[1];
  if ((cart[key] || 0) >= 20) { var m = card.querySelector(".perr"); m.textContent = "الحد الأقصى 20 قطعة"; return false; }
  cart[key] = (cart[key] || 0) + 1; cartRender();
  var er = card.querySelector(".perr"); er.className = "perr ok"; er.textContent = "✓ اتضافت للسلة";
  return true;
}

/* ---------- checkout ---------- */
function setCo(t, good) { var m = $("co-m"); m.textContent = t; m.className = good ? "ok" : "err"; }
function payVal() { var r = document.querySelector('input[name="pay"]:checked'); return r ? r.value : "cod"; }
function coSummary() {
  var lines = cartLines(), sub = 0, h = "";
  lines.forEach(function (l) {
    var ot = [l.size, l.color].filter(Boolean).join(" — ");
    sub += l.p.p * l.q;
    h += '<div class="sum"><span>' + esc(l.p.n) + (ot ? " (" + esc(ot) + ")" : "") + " × " + l.q + "</span><span>" + money(l.p.p * l.q) + "</span></div>";
  });
  $("co-items").innerHTML = h;
  $("co-sum").innerHTML = '<div class="sum"><span>المجموع</span><span>' + money(sub) + '</span></div><div class="sum"><span>الشحن</span><span>' + (D.ship ? money(D.ship) : "مجاني") + '</span></div><div class="sum t"><span>الإجمالي</span><span>' + money(sub + D.ship) + "</span></div>";
}
function openCheckout() {
  if (!cartLines().length) return;
  $("drawer").classList.remove("open");
  if (!$("kg").options.length) $("kg").innerHTML = '<option value="">اختر المحافظة</option>' + GOVS.map(function (g) { return "<option>" + esc(g) + "</option>"; }).join("");
  $("vfn").textContent = D.vf || "";
  if (!D.vf && payVal() === "vodafone_cash") document.querySelector('input[name="pay"][value="cod"]').checked = true;
  $("vf").hidden = payVal() !== "vodafone_cash";
  coSummary(); setCo("");
  $("co-form").hidden = false; $("co-done").hidden = true;
  $("co").classList.add("open");
}
async function placeOrder() {
  if ($("khp").value) return;
  var lines = cartLines(); if (!lines.length) { setCo("السلة فاضية"); return; }
  var name = $("kn").value.trim(), phone = normPhone($("kp").value), gov = $("kg").value, addr = $("ka").value.trim(), notes = $("kt").value.trim(), pay = payVal(), ref = $("kr").value.trim();
  if (name.length < 2) { setCo("اكتب اسمك بالكامل"); return; }
  if (!PHONE_RE.test(phone)) { setCo("رقم الموبايل غير صحيح (مثال: 01012345678)"); return; }
  if (!gov) { setCo("اختر المحافظة"); return; }
  if (addr.length < 8) { setCo("اكتب العنوان بالتفصيل"); return; }
  if (pay === "vodafone_cash" && (!D.vf || ref.length < 4)) { setCo("اكتب رقم المحفظة اللي حوّلت منها"); return; }
  if (!sb) { setCo("الخدمة غير متاحة الآن، حاول لاحقاً"); return; }
  for (var i = 0; i < lines.length; i++) if (!UUID_RE.test(lines[i].p.id)) { setCo("الطلب غير متاح حالياً، حدّث الصفحة وحاول تاني"); return; }
  var b = $("co-ok"); b.disabled = true; setCo("جاري إرسال الطلب...", true);
  try {
    var r = await sb.rpc("place_order", {
      p_name: name, p_phone: phone, p_address: addr, p_governorate: gov, p_notes: notes, p_payment: pay, p_ref: pay === "vodafone_cash" ? ref : "",
      p_items: lines.map(function (l) { return { product_id: l.p.id, qty: l.q, size: l.size, color: l.color }; })
    });
    if (r.error) throw r.error;
    var d = r.data || {};
    $("dno").textContent = d.order_no || ""; $("dtot").textContent = money(+d.total || 0);
    lastOrder = { no: d.order_no, phone: phone };
    try { localStorage.setItem(LAST, JSON.stringify(lastOrder)); } catch (e) {}
    cart = {}; cartRender(); setCo("");
    $("co-form").hidden = true; $("co-done").hidden = false;
  } catch (e) {
    var m = (e && e.message) || "";
    var map = { too_many: "وصلت للحد المسموح من الطلبات، حاول بعد ساعة", busy: "الموقع مشغول الآن، حاول بعد قليل", bad_size: "المقاس أو اللون غير صحيح، راجع السلة", bad_color: "المقاس أو اللون غير صحيح، راجع السلة", bad_product: "أحد المنتجات لم يعد متاحاً، حدّث الصفحة", bad_phone: "رقم الموبايل غير صحيح", bad_address: "العنوان قصير جداً" };
    var msg = "تعذر إرسال الطلب، حاول مرة أخرى";
    for (var k in map) if (m.indexOf(k) >= 0) msg = map[k];
    setCo(msg);
  }
  b.disabled = false;
}

/* ---------- order tracking (customer) ---------- */
function openTrack(no, ph) {
  $("drawer").classList.remove("open"); $("tm").textContent = ""; $("tres").innerHTML = "";
  var l = lastOrder; if (!l) { try { l = JSON.parse(localStorage.getItem(LAST) || "null"); } catch (e) { l = null; } }
  $("tno").value = no || (l && l.no) || ""; $("tph").value = ph || (l && l.phone) || "";
  $("tk").classList.add("open");
  if ($("tno").value && $("tph").value) trackOrder();
}
async function trackOrder() {
  var no = $("tno").value.trim().toUpperCase(), ph = normPhone($("tph").value);
  $("tm").textContent = ""; $("tres").innerHTML = "";
  if (!/^RQ-[0-9A-F]{8}$/.test(no)) { $("tm").textContent = "رقم الطلب غير صحيح"; return; }
  if (!PHONE_RE.test(ph)) { $("tm").textContent = "رقم الموبايل غير صحيح"; return; }
  if (!sb) { $("tm").textContent = "الخدمة غير متاحة الآن"; return; }
  var b = $("tgo"); b.disabled = true;
  try {
    var r = await sb.rpc("track_order", { p_order_no: no, p_phone: ph });
    if (r.error) throw r.error;
    var o = r.data;
    if (!o) { $("tm").textContent = "مفيش طلب بالبيانات دي، راجع الرقم والموبايل"; }
    else {
      var st = o.status === "cancelled" ? "cancelled" : o.status === "done" ? "done" : "new";
      var steps = st === "cancelled"
        ? '<span class="on">تم استلام الطلب</span><span class="bad">تم إلغاء الطلب</span>'
        : '<span class="on">تم استلام الطلب</span><span class="' + (st === "done" ? "on" : "") + '">تم التنفيذ</span>';
      var items = (o.items || []).map(function (i) {
        var ot = [i.size, i.color].filter(Boolean).join(" — ");
        return '<div class="sum"><span>' + esc(i.name) + (ot ? " (" + esc(ot) + ")" : "") + " × " + esc(i.qty) + "</span><span>" + money(i.price * i.qty) + "</span></div>";
      }).join("");
      var dt = ""; try { dt = new Date(o.created_at).toLocaleString("ar-EG"); } catch (e) {}
      $("tres").innerHTML = '<div class="cs"><div><b dir="ltr">' + esc(o.order_no) + '</b> <span class="st ' + st + '">' + (st === "new" ? "قيد المراجعة" : st === "done" ? "تم" : "ملغي") + '</span></div><small>' + esc(dt) + '</small><div class="steps">' + steps + "</div>" + items +
        '<div class="sum"><span>الشحن</span><span>' + (+o.shipping ? money(+o.shipping) : "مجاني") + '</span></div><div class="sum t"><span>الإجمالي</span><span>' + money(+o.total) + "</span></div></div>";
    }
  } catch (e) { $("tm").textContent = "تعذر التحقق الآن، حاول مرة أخرى"; }
  b.disabled = false;
}

/* ---------- reviews ---------- */
var RV_COLS = "id,product_id,reviewer_name,rating,comment,created_at", rvRate = 0;
function stars(n) { return "★★★★★".slice(0, n) + "☆☆☆☆☆".slice(0, 5 - n); }
async function loadReviews(pid) {
  if (!sb || !$("rvl")) return;
  try {
    var r = await sb.from("reviews").select(RV_COLS).eq("product_id", pid).order("created_at", { ascending: false }).limit(50);
    if (r.error) throw r.error;
    if (!$("rvl") || $("rvl").dataset.pid !== pid) return;
    var l = r.data || [], avg = l.length ? l.reduce(function (s, x) { return s + x.rating; }, 0) / l.length : 0;
    $("rvh").textContent = l.length ? " " + avg.toFixed(1) + " من 5 (" + l.length + " تقييم)" : "لسه مفيش تقييمات — كن أول من يقيّم بعد استلام طلبك";
    $("rvl").innerHTML = l.map(function (x) {
      var dt = ""; try { dt = new Date(x.created_at).toLocaleDateString("ar-EG"); } catch (e) {}
      return '<div class="rv"><div><b>' + esc(x.reviewer_name) + '</b> <span class="vb">✓ مشتري موثّق</span> <small>' + esc(dt) + '</small></div><div class="stars">' + stars(x.rating) + "</div>" + (x.comment ? "<p>" + esc(x.comment) + "</p>" : "") + "</div>";
    }).join("");
  } catch (e) { if ($("rvh")) $("rvh").textContent = ""; }
}
async function sendReview() {
  var pid = $("rvl").dataset.pid, nm = $("rvn").value.trim(), cm = $("rvt").value.trim(), no = $("rvo").value.trim().toUpperCase(), ph = normPhone($("rvp").value), m = $("rvm");
  m.className = "err";
  if (!rvRate) { m.textContent = "اختار عدد النجوم"; return; }
  if (nm.length < 2) { m.textContent = "اكتب اسمك"; return; }
  if (!/^RQ-[0-9A-F]{8}$/.test(no) || !PHONE_RE.test(ph)) { m.textContent = "اكتب رقم الطلب ورقم الموبايل صح"; return; }
  if (!sb) { m.textContent = "الخدمة غير متاحة الآن"; return; }
  var b = $("rvsend"); b.disabled = true; m.textContent = "";
  try {
    var r = await sb.rpc("add_review", { p_product: pid, p_name: nm, p_rating: rvRate, p_comment: cm, p_order_no: no, p_phone: ph });
    if (r.error) throw r.error;
    $("rvf").hidden = true; rvRate = 0; m.className = "ok"; m.textContent = "شكراً! تم إضافة تقييمك ✓"; loadReviews(pid);
  } catch (e) {
    var s = (e && e.message) || "";
    m.textContent = /not_done/.test(s) ? "التقييم متاح بعد استلام الطلب (حالته «تم»)" : /already/.test(s) ? "قيّمت المنتج ده قبل كده" : /no_order/.test(s) ? "مفيش طلب بالبيانات دي فيه المنتج ده" : "تعذر الإرسال، حاول مرة أخرى";
  }
  b.disabled = false;
}

/* ---------- product page ---------- */
function hidePV() { $("pv").classList.remove("open"); document.body.style.overflow = ""; if (C.BRAND) document.title = C.BRAND + " | متجر ملابس"; }
function closePV() { history.replaceState(null, "", location.pathname + location.search); hidePV(); }
function showProduct(id) {
  var p = find(id); if (!p) { hidePV(); return; }
  var im = p.im.length ? p.im : (p.i ? [p.i] : []), off = p.o > p.p, gv = { m: "رجالي", f: "حريمي", u: "للجنسين" };
  var main = im[0] ? '<img id="pmain" src="' + esc(imgUrl(im[0])) + '" alt="">' : '<div class="noimg">' + icon(p.c) + "</div>";
  var th = im.length > 1 ? '<div class="ths">' + im.map(function (x, k) { return '<img class="th' + (k ? "" : " on") + '" data-th="' + esc(imgUrl(x)) + '" src="' + esc(imgUrl(x)) + '" alt="">'; }).join("") + "</div>" : "";
  var rows = [["كود المنتج", p.sku], ["القسم", p.c], ["الفئة", gv[p.g] || ""], ["المقاسات", p.z.join(" • ")], ["الألوان", p.k.join(" • ")]].filter(function (r) { return r[1]; });
  var sug = D.products.filter(function (x) { return x.id !== p.id; }).map(function (x) { return { x: x, s: (x.c === p.c ? 2 : 0) + (x.g === p.g || x.g === "u" || p.g === "u" ? 1 : 0) }; })
    .sort(function (a, b) { return b.s - a.s; }).slice(0, 6).map(function (o, k) {
      var u = imgUrl(o.x.i);
      return '<div class="sc" data-o="' + esc(o.x.id) + '"><div class="img" style="background:' + COL[k % 6] + '">' + (u ? '<img src="' + esc(u) + '" alt="" loading="lazy">' : '<span>' + icon(o.x.c) + "</span>") + '</div><div class="t">' + esc(o.x.n) + "<br><b>" + o.x.p + " ج.م</b></div></div>";
    }).join("");
  $("pvc").innerHTML = '<div class="pvg"><div>' + main + th + '</div><div class="p pvbox" data-id="' + esc(p.id) + '"><h1 style="font-size:22px;margin:0">' + esc(p.n) + '</h1><div class="price">' + p.p + " ج.م" + (off ? " <s>" + p.o + "</s>" : "") + "</div>" +
    (p.d ? '<p style="margin:6px 0">' + esc(p.d).replace(/\n/g, "<br>") + "</p>" : "") +
    '<table class="spec">' + rows.map(function (r) { return "<tr><td>" + r[0] + "</td><td>" + esc(r[1]) + "</td></tr>"; }).join("") + "</table>" + ox(p) +
    '<button class="add" data-a="' + esc(p.id) + '">أضف للسلة</button><button class="buy" data-b="' + esc(p.id) + '">اشترِ الآن</button></div></div>' +
    '<h2>التقييمات والتعليقات</h2><div class="cs"><div id="rvh"></div><small id="rvm"></small><button class="sm" data-rvw="1"> اكتب تقييمك</button><div id="rvf" hidden><small>التقييم للعملاء اللي استلموا طلبهم (حالته «تم»). اكتب رقم طلبك وموبايلك للتأكد.</small><div>' + [1, 2, 3, 4, 5].map(function (n) { return '<button type="button" class="rs" data-rs="' + n + '">★</button>'; }).join("") + '</div><input class="fld" id="rvn" placeholder="اسمك" maxlength="40"><textarea class="fld" id="rvt" rows="3" maxlength="500" placeholder="رأيك في المنتج (اختياري)"></textarea><input class="fld" id="rvo" placeholder="رقم الطلب (RQ-XXXXXXXX)" maxlength="20" dir="ltr"><input class="fld" id="rvp" type="tel" inputmode="tel" placeholder="رقم الموبايل اللي اتطلب بيه" maxlength="14" dir="ltr"><button class="go" id="rvsend">إرسال التقييم</button></div><div id="rvl" data-pid="' + esc(p.id) + '"></div></div>' +
    (sug ? '<h2>قد يعجبك أيضاً</h2><div class="sg">' + sug + "</div>" : "");
  document.title = p.n + " | " + (C.BRAND || ""); rvRate = 0; loadReviews(p.id);
  $("pv").classList.add("open"); $("pv").scrollTop = 0; document.body.style.overflow = "hidden";
}
function route() { var m = /^#p-([0-9a-f-]{36})$/i.exec(location.hash); if (m) showProduct(m[1]); else hidePV(); }

/* ---------- admin: products & settings ---------- */
function note(t, good) { var m = $("msg"); m.textContent = t; m.className = good ? "ok" : "err"; m.hidden = false; }
function lst(s) {
  return s.split(/[,،]/).map(function (x) { return x.replace(/[|]/g, "").trim().slice(0, 20); }).filter(Boolean).slice(0, 15);
}
function arender() {
  $("alist").innerHTML = D.products.map(function (p) {
    return '<div class="it"><span>' + esc(p.n) + "<br><small>" + esc(p.sku) + " · " + p.p + " ج.م" + (p.o > p.p ? " (قبل " + p.o + ")" : "") + '</small></span><span><button data-e="' + esc(p.id) + '">تعديل</button> <button data-x="' + esc(p.id) + '">حذف</button></span></div>';
  }).join("") || '<div class="empty">مفيش منتجات</div>';
}
function clearForm() {
  eid = null; gal = []; newB = [];
  ["fn", "fsku", "fp", "fo", "ff", "fz", "fk", "fd"].forEach(function (i) { $(i).value = ""; });
  $("fimg").textContent = ""; galRender(); $("fsave").textContent = "إضافة المنتج"; $("fcancel").hidden = true;
}
function shrink(f, w, qa) {
  return new Promise(function (ok, no) {
    var r = new FileReader();
    r.onerror = no;
    r.onload = function () {
      var im = new Image();
      im.onerror = no;
      im.onload = function () {
        var s = Math.min(1, w / im.width), c = document.createElement("canvas");
        c.width = Math.max(1, Math.round(im.width * s)); c.height = Math.max(1, Math.round(im.height * s));
        c.getContext("2d").drawImage(im, 0, 0, c.width, c.height);
        c.toBlob(function (b) { b ? ok(b) : no(new Error("blob")); }, "image/jpeg", qa);
      };
      im.src = r.result;
    };
    r.readAsDataURL(f);
  });
}
async function uploadImg(blob, folder) {
  var path = folder + "/" + crypto.randomUUID() + ".jpg";
  var u = await sb.storage.from(BUCKET).upload(path, blob, { contentType: "image/jpeg", cacheControl: "31536000", upsert: false });
  if (u.error) throw u.error;
  return path;
}
async function removeImg(path) { if (path && PATH_RE.test(path)) { try { await sb.storage.from(BUCKET).remove([path]); } catch (e) {} } }
function errMsg(e) {
  var m = (e && e.message) || "";
  if (/row-level security|permission|policy/i.test(m)) return "غير مسموح — سجّل دخول بالتحقق الثنائي";
  return "تعذر الحفظ" + (m ? ": " + m.slice(0, 80) : "");
}
async function saveProduct() {
  if (!isAdmin || !sb) return;
  var n = $("fn").value.trim(), p = +$("fp").value, o = +$("fo").value || 0;
  if (n.length < 1 || n.length > 120) { note("اسم المنتج من 1 إلى 120 حرف"); return; }
  if (!(p > 0 && p <= 1000000)) { note("السعر غير صحيح"); return; }
  if (o && !(o > p && o <= 1000000)) { note("السعر قبل الخصم لازم يكون أكبر من السعر الحالي"); return; }
  var b = $("fsave"); b.disabled = true; $("msg").hidden = true;
  var ups = [];
  try {
    var old = eid ? find(eid) : null;
    var row = { name: n, category: $("fc").value, gender: $("fg").value, sizes: lst($("fz").value), colors: lst($("fk").value), price: p, old_price: o || null };
    var sk = $("fsku").value.trim().toUpperCase();
    if (sk) { if (!/^[A-Z0-9-]{2,30}$/.test(sk)) throw new Error("الكود حروف إنجليزية وأرقام وشرطة فقط"); row.sku = sk; }
    if (gal.length + newB.length > 8) throw new Error("الحد الأقصى 8 صور");
    for (var bi = 0; bi < newB.length; bi++) ups.push(await uploadImg(newB[bi], "products"));
    var imgs = gal.concat(ups); row.images = imgs; row.image_path = imgs[0] || null; row.description = $("fd").value.trim().slice(0, 1500);
    var r;
    if (eid) r = await sb.from("products").update(row).eq("id", eid);
    else {
      var min = 0; D.products.forEach(function (x) { if (x.so < min) min = x.so; });
      row.sort_order = min - 1;
      r = await sb.from("products").insert(row);
    }
    if (r.error) throw r.error;
    if (old) old.im.concat(old.i ? [old.i] : []).forEach(function (x) { if (imgs.indexOf(x) < 0) removeImg(x); });
    clearForm(); await load(); note("تم الحفظ ✓", true);
  } catch (e) {
    ups.forEach(removeImg);
    note(errMsg(e));
  }
  b.disabled = false;
}
async function deleteProduct(id) {
  if (!isAdmin || !sb) return;
  try {
    var x = find(id), r = await sb.from("products").delete().eq("id", id);
    if (r.error) throw r.error;
    if (x && x.i) removeImg(x.i);
    await load(); note("تم الحذف ✓", true);
  } catch (e) { note(errMsg(e)); }
}
async function saveSettings() {
  if (!isAdmin || !sb) return;
  var ship = +$("fsh").value || 0, vf = $("fvf").value.replace(/\D/g, "");
  if (ship < 0 || ship > 10000) { note("سعر الشحن غير صحيح"); return; }
  if (vf && !PHONE_RE.test(vf)) { note("رقم فودافون كاش غير صحيح (11 رقم يبدأ بـ 01)"); return; }
  var urls = [$("ffb").value.trim(), $("fig").value.trim(), $("ftk").value.trim()];
  for (var ui = 0; ui < 3; ui++) if (urls[ui] && !hu(urls[ui])) { note("روابط السوشيال لازم تبدأ بـ https://"); return; }
  var b = $("fss"); b.disabled = true; $("msg").hidden = true;
  var newPath = null;
  try {
    var row = { id: 1, announcement: $("fa").value.trim().slice(0, 200), hero_title: $("ft").value.trim().slice(0, 120), hero_subtitle: $("fs").value.trim().slice(0, 200), shipping_fee: ship, vodafone_cash_number: vf || null, facebook_url: urls[0] || null, instagram_url: urls[1] || null, tiktok_url: urls[2] || null, address: $("fadr").value.trim().slice(0, 200), updated_at: new Date().toISOString() };
    var oldBg = D.bg;
    if (bgBlob === "reset") row.hero_image_path = null;
    else if (bgBlob) { newPath = await uploadImg(bgBlob, "site"); row.hero_image_path = newPath; }
    var r = await sb.from("site_settings").upsert(row);
    if (r.error) throw r.error;
    if ((bgBlob === "reset" || newPath) && oldBg) removeImg(oldBg);
    bgBlob = null; $("fbg").value = "";
    await load(); note("تم حفظ الإعدادات ✓", true);
  } catch (e) { if (newPath) removeImg(newPath); note(errMsg(e)); }
  b.disabled = false;
}
function groupBySku(names, map) {
  var groups = {}, bad = [];
  names.forEach(function (n) {
    var b = n.replace(/\.[^.]+$/, "").toUpperCase(), ix = 1, m;
    if (!map[b]) { m = /^(.+)[-_]([1-8])$/.exec(b); if (m && map[m[1]]) { b = m[1]; ix = +m[2]; } else { bad.push(n); return; } }
    (groups[b] = groups[b] || []).push({ n: n, ix: ix });
  });
  return { groups: groups, bad: bad };
}
async function bulkUpload() {
  var fs = Array.prototype.slice.call(this.files || []); this.value = "";
  if (!fs.length || !isAdmin || !sb) return;
  var map = {}, byName = {}, e = $("fbm");
  D.products.forEach(function (p) { if (p.sku) map[p.sku] = p; });
  fs.forEach(function (f) { byName[f.name] = f; });
  var gr = groupBySku(fs.map(function (f) { return f.name; }), map), bad = gr.bad.slice(), codes = Object.keys(gr.groups), done = 0, imgs = 0;
  for (var i = 0; i < codes.length; i++) {
    var p = map[codes[i]], base = p.im.length ? p.im : (p.i ? [p.i] : []), ups = [];
    var g = gr.groups[codes[i]].sort(function (a, b) { return a.ix - b.ix; }).slice(0, Math.max(8 - base.length, 0));
    e.textContent = "جاري الرفع " + (i + 1) + "/" + codes.length + " ...";
    try {
      for (var k = 0; k < g.length; k++) ups.push(await uploadImg(await shrink(byName[g[k].n], 800, 0.78), "products"));
      if (!ups.length) continue;
      var all = base.concat(ups), r = await sb.from("products").update({ images: all, image_path: all[0] }).eq("id", p.id);
      if (r.error) throw r.error;
      done++; imgs += ups.length;
    } catch (er) { ups.forEach(removeImg); bad.push(codes[i]); }
  }
  e.textContent = "تم ربط " + imgs + " صورة بـ " + done + " منتج" + (bad.length ? " — لم تُربط: " + bad.slice(0, 8).join("، ") + (bad.length > 8 ? " ..." : "") : "");
  await load();
}
function skuCsv() {
  var rows = [["الكود", "الاسم", "القسم", "السعر"]].concat(D.products.map(function (p) { return [p.sku, p.n, p.c, p.p]; }));
  var t = "\ufeff" + rows.map(function (r) { return r.map(function (c) { return '"' + String(c).replace(/"/g, '""') + '"'; }).join(","); }).join("\r\n");
  var a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([t], { type: "text/csv;charset=utf-8" })); a.download = "ravqen-skus.csv";
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(function () { URL.revokeObjectURL(a.href); }, 5000);
}
function backup() {
  var data = JSON.stringify({ exported_at: new Date().toISOString(), site: { announcement: D.ann, hero_title: D.t, hero_subtitle: D.s, hero_image_path: D.bg, shipping_fee: D.ship, vodafone_cash_number: D.vf }, products: D.products, orders: OR }, null, 1);
  var a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([data], { type: "application/json" }));
  a.download = "ravqen-backup-" + new Date().toISOString().slice(0, 10) + ".json";
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(function () { URL.revokeObjectURL(a.href); }, 5000);
}

/* ---------- admin: orders ---------- */
function intl(p) { return /^0/.test(p) ? "2" + p : p; }
function onew() { return OR.filter(function (o) { return o.status === "new"; }).length; }
function obadge() { var n = onew(); $("ordn").textContent = n; $("ordn").hidden = !n; }
async function loadOrders() {
  if (!isAdmin || !sb) return;
  try {
    var r = await sb.from("orders").select("*, order_items(*)").order("created_at", { ascending: false }).limit(300);
    if (r.error) throw r.error;
    OR = r.data || []; $("om").textContent = "";
  } catch (e) { $("om").textContent = "تعذر تحميل الطلبات"; }
  obadge(); if ($("od").classList.contains("open")) orender();
}
function orender() {
  $("ogn").innerHTML = [["all", "الكل"], ["new", "جديد (" + onew() + ")"], ["done", "تم"], ["cancelled", "ملغي"], ["reviews", "تعليقات"]].map(function (g) { return '<button class="' + (g[0] == ofilter ? "on" : "") + '" data-of="' + g[0] + '">' + g[1] + "</button>"; }).join("");
  if (ofilter === "reviews") { loadAdminReviews(); return; }
  var list = OR.filter(function (o) { return ofilter === "all" || o.status === ofilter; });
  $("olist").innerHTML = list.map(function (o) {
    var items = (o.order_items || []).map(function (i) {
      var ot = [i.size, i.color].filter(Boolean).join(" — ");
      return "<div>• " + (i.sku ? "[" + esc(i.sku) + "] " : "") + esc(i.name) + (ot ? " (" + esc(ot) + ")" : "") + " × " + esc(i.qty) + " — " + money(i.unit_price * i.qty) + "</div>";
    }).join("");
    var dt = ""; try { dt = new Date(o.created_at).toLocaleString("ar-EG"); } catch (e) {}
    var pay = o.payment_method === "vodafone_cash" ? " فودافون كاش (من: " + esc(o.payment_ref) + ")" : " الدفع عند الاستلام";
    var msg = "مرحباً " + o.customer_name + "، بخصوص طلبك رقم " + o.order_no + " من RAVQEN";
    var btns = "";
    if (o.status !== "done") btns += '<button class="gd" data-oid="' + esc(o.id) + '" data-st="done">✓ تم</button>';
    if (o.status !== "cancelled") btns += '<button class="rj" data-oid="' + esc(o.id) + '" data-st="cancelled">✗ ملغي</button>';
    if (o.status !== "new") btns += '<button data-oid="' + esc(o.id) + '" data-st="new">↩ رجّعه جديد</button>';
    return '<div class="oc"><div><b dir="ltr">' + esc(o.order_no) + '</b> <span class="st ' + esc(o.status) + '">' + esc(ST_LABEL[o.status] || o.status) + '</span></div><small>' + esc(dt) + "</small>" +
      "<div><b>" + esc(o.customer_name) + '</b> — <span dir="ltr">' + esc(o.phone) + "</span></div>" +
      "<div>" + esc(o.governorate) + " — " + esc(o.address) + "</div>" + (o.notes ? "<div> " + esc(o.notes) + "</div>" : "") +
      "<div>" + items + "</div><div>" + pay + "</div>" +
      '<div class="sum t"><span>الإجمالي (شامل الشحن ' + money(+o.shipping) + ')</span><span>' + money(+o.total) + "</span></div>" +
      '<div class="row"><a class="wa" target="_blank" rel="noopener noreferrer" href="https://wa.me/' + esc(intl(o.phone)) + "?text=" + encodeURIComponent(msg) + '"> واتساب</a><a href="tel:' + esc(o.phone) + '"> اتصال</a>' + btns + "</div></div>";
  }).join("") || '<div class="empty">مفيش طلبات</div>';
}
async function loadAdminReviews() {
  if (!isAdmin || !sb) return;
  try {
    var r = await sb.from("reviews").select(RV_COLS).order("created_at", { ascending: false }).limit(100);
    if (r.error) throw r.error;
    $("olist").innerHTML = (r.data || []).map(function (x) {
      var p = find(x.product_id);
      return '<div class="oc"><div><b>' + esc(x.reviewer_name) + "</b> — " + esc(p ? p.n : "") + '</div><div class="stars">' + stars(x.rating) + "</div>" + (x.comment ? "<div>" + esc(x.comment) + "</div>" : "") + '<div class="row"><button class="rj" data-rd="' + esc(x.id) + '"> حذف</button></div></div>';
    }).join("") || '<div class="empty">مفيش تعليقات</div>';
  } catch (e) { $("om").textContent = "تعذر تحميل التعليقات"; }
}
async function setStatus(id, st) {
  if (!isAdmin || !sb) return;
  try {
    var r = await sb.from("orders").update({ status: st, status_updated_at: new Date().toISOString() }).eq("id", id);
    if (r.error) throw r.error;
    await loadOrders();
  } catch (e) { $("om").textContent = errMsg(e); }
}

/* ---------- auth (password + TOTP, enforced again by the database) ---------- */
function armIdle() {
  clearTimeout(idleT);
  if (isAdmin && sb) idleT = setTimeout(function () { sb.auth.signOut(); }, IDLE_MS);
}
function setAdmin(on) {
  var was = isAdmin;
  isAdmin = !!on; $("adm").hidden = !on; $("ordb").hidden = !on;
  if (!on) { $("ad").classList.remove("open"); $("od").classList.remove("open"); OR = []; obadge(); clearInterval(pollT); pollT = null; }
  else if (!was) { loadOrders(); clearInterval(pollT); pollT = setInterval(loadOrders, 60000); }
  armIdle();
}
async function evalSession() {
  if (!sb) return false;
  try {
    var s = await sb.auth.getSession();
    if (!s.data || !s.data.session) { setAdmin(false); return false; }
    var a = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
    var on = !!(a.data && a.data.currentLevel === "aal2");
    setAdmin(on); return on;
  } catch (e) { setAdmin(false); return false; }
}
function showStep(s) {
  $("st-cred").hidden = s !== "cred";
  $("st-enroll").hidden = s !== "enroll";
  $("st-code").hidden = s !== "code";
  $("st-verify").hidden = !(s === "enroll" || s === "code");
  $("lm").textContent = "";
}
function openLogin() { showStep("cred"); $("lg").classList.add("open"); }
function closeLogin() { $("lg").classList.remove("open"); $("lp").value = ""; $("lc").value = ""; }
async function mfaStep() {
  var a = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
  if (a.data && a.data.currentLevel === "aal2") return finish();
  var f = await sb.auth.mfa.listFactors();
  var ver = (f.data && f.data.totp) || [];
  if (ver.length) { factorId = ver[0].id; showStep("code"); $("lc").focus(); return; }
  var all = (f.data && f.data.all) || [];
  for (var i = 0; i < all.length; i++) if (all[i].factor_type === "totp" && all[i].status !== "verified") await sb.auth.mfa.unenroll({ factorId: all[i].id });
  var e = await sb.auth.mfa.enroll({ factorType: "totp", friendlyName: "RAVQEN-" + Date.now() });
  if (e.error) { $("lm").textContent = "تعذر تفعيل التحقق الثنائي"; return; }
  factorId = e.data.id; $("qr").src = e.data.totp.qr_code; $("sec").textContent = e.data.totp.secret;
  showStep("enroll"); $("lc").focus();
}
async function finish() {
  closeLogin();
  history.replaceState(null, "", location.pathname + location.search);
  await evalSession();
}
async function doLogin() {
  if (!sb) { $("lm").textContent = "الخدمة غير متاحة الآن"; return; }
  var b = $("lgo"); b.disabled = true; $("lm").textContent = "";
  try {
    var r = await sb.auth.signInWithPassword({ email: $("le").value.trim(), password: $("lp").value });
    if (r.error) { await delay(1200); $("lm").textContent = "بيانات الدخول غير صحيحة"; }
    else await mfaStep();
  } catch (e) { $("lm").textContent = "تعذر الدخول، حاول مرة أخرى"; }
  b.disabled = false;
}
async function doVerify() {
  var code = $("lc").value.replace(/\D/g, "");
  if (code.length !== 6) { $("lm").textContent = "اكتب 6 أرقام"; return; }
  var b = $("lvo"); b.disabled = true;
  try {
    var v = await sb.auth.mfa.challengeAndVerify({ factorId: factorId, code: code });
    if (v.error) { await delay(1000); $("lm").textContent = "الكود غير صحيح"; $("lc").value = ""; }
    else await finish();
  } catch (e) { $("lm").textContent = "تعذر التحقق، حاول مرة أخرى"; }
  b.disabled = false;
}
function checkHash() { if (location.hash === "#admin" && sb) evalSession().then(function (on) { if (!on) openLogin(); }); }

/* ---------- events ---------- */
$("cats").innerHTML = CATS.slice(1).map(function (c) { return '<button class="cat" data-c="' + esc(c[0]) + '"><strong>' + esc(c[0]) + "</strong></button>"; }).join("");
$("fc").innerHTML = CATS.slice(1).map(function (c) { return "<option>" + esc(c[0]) + "</option>"; }).join("");

document.addEventListener("click", function (e) {
  var d = e.target.dataset || {};
  if (isAdmin) armIdle();
  if (d.g !== undefined && d.g !== "") { gen = d.g == "x" ? "" : d.g; lim = 24; render(); }
  if (d.c) { cat = d.c; lim = 24; render(); window.scrollTo({ top: document.querySelector("main").offsetTop - 60, behavior: "smooth" }); }
  var op = e.target.closest && e.target.closest("[data-o]");
  if (op) location.hash = "p-" + op.dataset.o;
  if (d.th) { $("pmain").src = d.th; Array.prototype.forEach.call(document.querySelectorAll(".th[data-th]"), function (t) { t.classList.toggle("on", t === e.target); }); }
  if (d.gx !== undefined) { gal.splice(+d.gx, 1); galRender(); }
  if (d.gm !== undefined) { gal.unshift(gal.splice(+d.gm, 1)[0]); galRender(); }
  if (d.more) { lim += 24; render(); }
  if (d.rvw) $("rvf").hidden = !$("rvf").hidden;
  if (d.rs) { rvRate = +d.rs; Array.prototype.forEach.call(document.querySelectorAll(".rs"), function (s) { s.classList.toggle("on", +s.dataset.rs <= rvRate); }); }
  if (e.target.id === "rvsend") sendReview();
  if (d.rd) { if (e.target.dataset.sure) { sb.from("reviews").delete().eq("id", d.rd).then(loadAdminReviews); } else { e.target.dataset.sure = "1"; e.target.textContent = "تأكيد الحذف؟"; } }
  if (d.a) addToCart(d.a, e.target.closest(".p"));
  if (d.b) { if (addToCart(d.b, e.target.closest(".p"))) openCheckout(); }
  if (d.p) { if (cart[d.p] < 20) cart[d.p]++; cartRender(); }
  if (d.m) { if (--cart[d.m] <= 0) delete cart[d.m]; cartRender(); }
  if (d.of) { ofilter = d.of; orender(); }
  if (d.oid && d.st) {
    if (d.st === "cancelled" && !e.target.dataset.sure) { e.target.dataset.sure = "1"; e.target.textContent = "تأكيد الإلغاء؟"; }
    else setStatus(d.oid, d.st);
  }
  if (d.x) {
    if (e.target.dataset.sure) deleteProduct(d.x);
    else { e.target.dataset.sure = "1"; e.target.textContent = "تأكيد الحذف؟"; }
  }
  if (d.e) {
    var p = find(d.e); if (!p) return;
    eid = p.id; gal = (p.im.length ? p.im : (p.i ? [p.i] : [])).slice(); newB = [];
    $("fn").value = p.n; $("fc").value = p.c; $("fg").value = p.g || "u";
    $("fz").value = p.z.join(", "); $("fk").value = p.k.join(", ");
    $("fp").value = p.p; $("fo").value = p.o || "";
    $("fd").value = p.d || ""; $("fsku").value = p.sku || ""; galRender(); $("fimg").textContent = "";
    $("fsave").textContent = "حفظ التعديل"; $("fcancel").hidden = false;
    $("ad").querySelector(".panel").scrollTop = 0;
  }
});
var qT;
$("q").addEventListener("input", function (e) { var v = e.target.value.trim(); clearTimeout(qT); qT = setTimeout(function () { q = v; lim = 24; render(); }, 150); });
$("cb").onclick = function () { $("drawer").classList.add("open"); };
$("cx").onclick = function () { $("drawer").classList.remove("open"); };
$("drawer").addEventListener("click", function (e) { if (e.target == this) this.classList.remove("open"); });
$("cogo").onclick = openCheckout;
$("cox").onclick = function () { $("co").classList.remove("open"); };
$("co-ok").onclick = placeOrder;
Array.prototype.forEach.call(document.querySelectorAll('input[name="pay"]'), function (r) { r.addEventListener("change", function () { $("vf").hidden = payVal() !== "vodafone_cash"; }); });
$("trkb").onclick = function () { openTrack(); };
$("trkf").onclick = function () { openTrack(); };
$("dtrk").onclick = function () { $("co").classList.remove("open"); openTrack(lastOrder && lastOrder.no, lastOrder && lastOrder.phone); };
$("tkx").onclick = function () { $("tk").classList.remove("open"); };
$("tgo").onclick = trackOrder;
$("adm").onclick = function () {
  $("fa").value = D.ann || ""; $("ft").value = D.t; $("fs").value = D.s; $("fsh").value = D.ship || ""; $("fvf").value = D.vf || ""; $("ffb").value = D.fb || ""; $("fig").value = D.ig || ""; $("ftk").value = D.tk || ""; $("fadr").value = D.addr || "";
  $("msg").hidden = true; arender(); $("ad").classList.add("open");
};
$("ax").onclick = function () { $("ad").classList.remove("open"); };
$("ordb").onclick = function () { $("od").classList.add("open"); orender(); loadOrders(); };
$("odx").onclick = function () { $("od").classList.remove("open"); };
$("fcancel").onclick = clearForm;
$("fsave").onclick = saveProduct;
$("fss").onclick = saveSettings;
$("bk").onclick = backup;
$("bkc").onclick = skuCsv;
$("fbulk").onchange = bulkUpload;
$("ff").onchange = async function () {
  var fs = Array.prototype.slice.call(this.files || []);
  if (!fs.length) return;
  if (gal.length + newB.length + fs.length > 8) { $("fimg").textContent = "الحد الأقصى 8 صور للمنتج"; this.value = ""; return; }
  $("fimg").textContent = "جاري تجهيز الصور...";
  try { for (var k = 0; k < fs.length; k++) newB.push(await shrink(fs[k], 800, 0.78)); galRender(); }
  catch (e) { $("fimg").textContent = "إحدى الصور ماينفعش، جرب غيرها"; }
  this.value = "";
};
function galRender() {
  $("fgal").innerHTML = gal.map(function (x, k) { return '<span class="gi"><img class="th" src="' + esc(imgUrl(x)) + '" alt=""><button data-gm="' + k + '">' + (k ? " رئيسية" : "الرئيسية") + '</button><button data-gx="' + k + '">✕</button></span>'; }).join("");
  $("fimg").textContent = newB.length ? "+" + newB.length + " صورة جديدة هتترفع عند الحفظ" : "";
}
$("fbg").onchange = async function () {
  var f = this.files[0]; if (!f) return;
  try { bgBlob = await shrink(f, 1600, 0.74); note("تم اختيار الخلفية — اضغط «حفظ الإعدادات»", true); }
  catch (e) { bgBlob = null; note("الصورة دي ماينفعش، جرب غيرها"); }
};
$("fbgx").onclick = function () { bgBlob = "reset"; note("هترجع الخلفية الافتراضية — اضغط «حفظ الإعدادات»", true); };
$("lo").onclick = async function () { if (sb) await sb.auth.signOut(); setAdmin(false); };
$("lx").onclick = closeLogin;
$("lgo").onclick = doLogin;
$("lvo").onclick = doVerify;
$("lp").addEventListener("keydown", function (e) { if (e.key === "Enter") doLogin(); });
$("lc").addEventListener("keydown", function (e) { if (e.key === "Enter") doVerify(); });
$("pvx").onclick = closePV;
window.addEventListener("hashchange", function () { checkHash(); route(); });

/* ---------- brand / theme from config.js ---------- */
if (C.ACCENT) document.documentElement.style.setProperty("--yl", C.ACCENT);
if (C.ACCENT2) document.documentElement.style.setProperty("--or", C.ACCENT2);
if (C.BRAND) document.title = C.BRAND + " | متجر ملابس";
if (C.PHONE && /^[0-9]{11}$/.test(C.PHONE)) $("fph").textContent = C.PHONE;
if (C.BRAND) $("fbr").textContent = C.BRAND;
[["fbk", "FACEBOOK"], ["ins", "INSTAGRAM"], ["tkt", "TIKTOK"]].forEach(function (s) { var u = C[s[1]]; if (u && /^https:\/\//.test(u)) { $(s[0]).href = u; $(s[0]).hidden = false; } });
if (C.ADDRESS) { $("fad").textContent = C.ADDRESS; $("fad").hidden = false; }
$("fcart").onclick = function () { $("drawer").classList.add("open"); };

/* ---------- start ---------- */
if (sb) {
  sb.auth.onAuthStateChange(function () { setTimeout(evalSession, 0); });
}
load().then(function () { route(); evalSession().then(function () { checkHash(); }); });
