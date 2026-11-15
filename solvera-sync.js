// solvera-sync.js
// Membaca produk & grafik dari Firebase (Firestore) lalu menerapkannya ke web utama.
// Pasang SEBELUM scripts.js. Data terakhir disimpan di browser pengunjung agar tampil instan.
(function () {
  const FB = {
    apiKey: "AIzaSyA_GwRQejSJVrXreJafJ1Nh6kF4ciXxMgM",
    authDomain: "solvera-6309d.firebaseapp.com",
    projectId: "solvera-6309d",
    storageBucket: "solvera-6309d.firebasestorage.app",
    messagingSenderId: "825061104583",
    appId: "1:825061104583:web:2ab8faef6e77b572d2d7e2"
  };
  const V = "13.3.0", KEY = "solveraDataCache", TS = "solveraDataTs", RL = "solveraReloadAt";
  const rp = n => "Rp " + Number(n).toLocaleString("id-ID");
  const safeLink = u => { u = String(u || "").trim(); return u && !/^\s*(javascript|data|vbscript):/i.test(u) ? u : ""; };
  const read = k => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };

  // Samakan harga/nama barang di keranjang pengunjung. Return true kalau ada yang berubah.
  function syncCart(D) {
    if (!D || !Array.isArray(D.products)) return false;
    try {
      const cart = JSON.parse(localStorage.getItem("solveraCart") || "[]");
      let changed = false;
      cart.forEach(i => {
        const p = D.products.find(x => x.id === i.id);
        if (!p) return;
        if (Number(i.price) !== Number(p.price)) { i.price = Number(p.price); changed = true; }
        if (i.name !== p.name) { i.name = p.name; changed = true; }
      });
      if (changed) localStorage.setItem("solveraCart", JSON.stringify(cart));
      return changed;
    } catch (e) { return false; }
  }

  function swap(root, from, to) {
    if (!from || from === to) return;
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let n;
    while ((n = w.nextNode())) {
      if (n.nodeValue.includes(from)) n.nodeValue = n.nodeValue.split(from).join(to);
    }
  }

  function setGroup(g, r, max) {
    const v = Number(r.value) || 0;
    const bar = g.querySelector(".bar-holo");
    bar.style.setProperty("--height", Math.max(4, Math.round(v / max * 100)) + "%");
    bar.dataset.month = r.month;
    bar.dataset.value = rp(v);
    bar.dataset.unit = String(r.unit || 0);
    const top = g.querySelector(".bar-top-value");
    if (top) top.textContent = (v / 1000).toLocaleString("id-ID", { maximumFractionDigits: 1 }) + " rb";
    const tip = g.querySelector(".chart-tooltip");
    if (tip) tip.innerHTML = r.month + ':<br class="md:hidden"> ' + rp(v);
    const lbl = g.querySelector(".bar-label-holo");
    if (lbl) lbl.textContent = String(r.month).slice(0, 3);
  }

  // live=false: sebelum scripts.js jalan (boleh ubah struktur).
  // live=true : data baru datang belakangan; kalau struktur harus berubah, minta reload.
  // Stok: kosong = tidak dilacak. 0 = tombol beli dimatikan. 1-5 = "Sisa N pcs" (merah). Lebih dari 5 = "Stok: N pcs" (hijau).
  function setStock(card, stock) {
    const tracked = stock != null && isFinite(stock);
    const out = tracked && stock <= 0;
    card.querySelectorAll(".btn-add-only, .btn-buy-now").forEach(b => {
      if (b.dataset.orig === undefined) b.dataset.orig = b.innerHTML;
      b.disabled = out;
      b.style.opacity = out ? ".5" : "";
      b.style.cursor = out ? "not-allowed" : "";
      if (b.classList.contains("btn-buy-now")) b.innerHTML = out ? "Stok habis" : b.dataset.orig;
    });
    let info = card.querySelector(".stok-info");
    const text = !tracked ? "" : out ? "Stok habis" : stock <= 5 ? "Sisa " + stock + " pcs" : "Stok: " + stock + " pcs";
    if (!text) { if (info) info.remove(); return; }
    if (!info) {
      const first = card.querySelector(".btn-add-only, .btn-buy-now");
      if (!first) return;
      info = document.createElement("div");
      info.className = "stok-info";
      info.style.cssText = "font-size:12px;font-weight:800;color:#c0392b;margin:6px 0";
      first.parentElement.insertAdjacentElement("beforebegin", info);
    }
    info.style.color = (out || stock <= 5) ? "#c0392b" : "#2F6742";
    info.textContent = text;
  }

  let TT = null;
  const safeSrc = u => { u = String(u || "").trim(); return /^(javascript|vbscript):/i.test(u) ? "" : u; };

  function apply(D, live) {
    const products = Array.isArray(D.products) ? D.products : [];
    const rows = D.chart && Array.isArray(D.chart.rows) ? D.chart.rows : [];
    const isDetail = document.body.dataset.header === "fixed";
    const grid = document.querySelector(".product-vertical-grid");
    const cards = [...document.querySelectorAll(".product-card-vertical[data-id]")];
    const box = document.querySelector(".chart-bars-container-holo");
    const missing = grid && cards.length ? products.filter(p => !cards.some(c => c.dataset.id === p.id)) : [];
    const groupCount = box ? box.querySelectorAll(".chart-bar-group").length : 0;

    if (live && (missing.length || (rows.length && box && groupCount !== rows.length))) return "reload";

    // Produk baru: gandakan kartu pertama
    if (missing.length) {
      const tpl = cards[0];
      missing.forEach(p => {
        const c = tpl.cloneNode(true);
        c.querySelectorAll("[onclick]").forEach(el =>
          el.setAttribute("onclick", el.getAttribute("onclick").replace("id=" + tpl.dataset.id, "id=" + p.id)));
        c.querySelector(".product-badge-holo")?.remove();
        c.dataset.id = p.id;
        grid.appendChild(c);
        cards.push(c);
      });
    }

    cards.forEach(card => {
      const p = products.find(x => x.id === card.dataset.id);
      if (!p) { if (!isDetail && products.length) card.style.display = "none"; return; }
      if (!isDetail) card.style.display = p.active === false ? "none" : "";
      const oldName = card.dataset.name, oldPrice = rp(card.dataset.price);
      const root = isDetail ? document.body : card;
      swap(root, oldName, p.name);
      swap(root, oldPrice, rp(p.price));
      card.dataset.name = p.name;
      card.dataset.price = String(p.price);
      setStock(card, p.stock);
      if (p.img) {
        card.dataset.img = p.img;
        const img = card.querySelector("img");
        if (img && !isDetail) { img.src = p.img; img.alt = p.name; }
      }
      if (!isDetail) {
        if (p.rating != null && isFinite(p.rating)) {
          const rb = card.querySelector(".product-rating");
          if (rb) {
            const r = Number(p.rating);
            rb.querySelectorAll("i").forEach((el, i) => {
              el.className = r >= i + 1 ? "fa-solid fa-star" : r >= i + 0.5 ? "fa-solid fa-star-half-stroke" : "fa-regular fa-star";
            });
            const num = rb.querySelector(".rating-number");
            if (num) num.textContent = "(" + r.toFixed(1) + ")";
          }
        }
        if (p.desc) { const d = card.querySelector(".product-short-desc"); if (d) d.textContent = p.desc; }
        const go = safeLink(p.link);
        if (go) {
          const a = card.querySelector(".product-read-more"); if (a) a.href = go;
          card.querySelectorAll("[onclick]").forEach(el => { el.onclick = () => { window.location.href = go; }; });
        }
      }
    });

    // Grafik
    if (rows.length && box && groupCount) {
      const max = Math.max(...rows.map(r => Number(r.value) || 0), 1);
      const total = rows.reduce((t, r) => t + (Number(r.value) || 0), 0);
      if (!live) {
        const tpl = box.querySelector(".chart-bar-group");
        let gs = box.querySelectorAll(".chart-bar-group");
        while (gs.length > rows.length) { gs[gs.length - 1].remove(); gs = box.querySelectorAll(".chart-bar-group"); }
        while (gs.length < rows.length) { box.appendChild(tpl.cloneNode(true)); gs = box.querySelectorAll(".chart-bar-group"); }
      }
      box.querySelectorAll(".chart-bar-group").forEach((g, i) => {
        g.querySelector(".bar-holo").classList.remove("active");
        setGroup(g, rows[i], max);
      });
      const set = (id, t) => { const el = document.getElementById(id); if (el) el.textContent = t; };
      set("statMax", rp(max));
      set("statAvg", rp(Math.round(total / rows.length)));
      const upd = document.querySelector(".stat-value-update");
      if (upd && D.updated && upd.lastChild && upd.lastChild.nodeType === 3) upd.lastChild.nodeValue = " " + D.updated;
    }
    // Kartu tim: dibangun ulang dari data (tidak ada handler JS yang terikat, jadi aman diubah kapan saja)
    const tg = document.querySelector(".team-grid");
    if (tg && Array.isArray(D.team) && D.team.length) {
      if (!TT) { const t0 = tg.querySelector(".team-card"); if (t0) TT = t0.cloneNode(true); }
      if (TT) {
        tg.innerHTML = "";
        D.team.forEach(m => {
          const c = TT.cloneNode(true);
          c.querySelector(".team-name").textContent = m.name;
          c.querySelector(".team-position").textContent = m.position || "";
          const im = c.querySelector(".team-img");
          const src = safeSrc(m.photo);
          if (src) { im.src = src; im.style.visibility = ""; } else { im.removeAttribute("src"); im.style.visibility = "hidden"; }
          im.alt = "Foto " + m.name;
          tg.appendChild(c);
        });
      }
    }
    return "ok";
  }

  // Indikator loading: bar tipis di atas + keterangan kecil di bawah.
  let LD = null;
  function loading(on, text, block, done) {
    if (!on) { if (LD) { LD.remove(); LD = null; } return; }
    if (!document.getElementById("slv-style")) {
      const st = document.createElement("style");
      st.id = "slv-style";
      st.textContent = "@keyframes slvbar{0%{left:-40%}100%{left:100%}}@keyframes slvspin{to{transform:rotate(360deg)}}" +
        "#slv-bar{position:fixed;top:0;left:0;right:0;height:3px;z-index:99999;overflow:hidden}#slv-bar i{position:absolute;top:0;height:100%;width:40%;background:#2F6742;animation:slvbar 1s linear infinite}" +
        "#slv-pill{position:fixed;left:50%;bottom:20px;transform:translateX(-50%);z-index:99999;background:#223327;color:#fff;font:700 12px system-ui,sans-serif;padding:8px 14px;border-radius:999px;box-shadow:0 6px 20px rgba(0,0,0,.25);display:flex;gap:8px;align-items:center}" +
        "#slv-pill b{width:12px;height:12px;border:2px solid #8AFFB1;border-top-color:transparent;border-radius:50%;animation:slvspin .7s linear infinite}" +
        "#slv-block{position:fixed;inset:0;z-index:99998;background:rgba(255,255,255,.75)}";
      document.head.appendChild(st);
    }
    if (!LD) { LD = document.createElement("div"); document.body.appendChild(LD); }
    LD.innerHTML = (block ? '<div id="slv-block"></div>' : "") + (done ? "" : '<div id="slv-bar"><i></i></div>') +
      '<div id="slv-pill">' + (done ? "" : "<b></b>") + text + "</div>";
  }

  // Tampilkan loading selama data diperiksa; hilang setelah tampilan benar-benar terbarui.
  async function refresh() {
    const showT = setTimeout(() => loading(true, "Memperbarui data\u2026"), 250);   // tidak berkedip kalau cepat
    const guard = setTimeout(() => loading(false), 10000);                      // jaga-jaga kalau offline
    const res = await fetchFresh();
    clearTimeout(showT); clearTimeout(guard);
    if (res === "reload") { loading(true, "Memperbarui tampilan\u2026", true); location.reload(); return; }
    if (res === "updated") { loading(true, "Data diperbarui \u2713", false, true); setTimeout(() => loading(false), 1500); return; }
    loading(false);
  }

  async function fetchFresh() {
    try {
      const [{ initializeApp }, { getFirestore, collection, getDocs, doc, getDoc }] = await Promise.all([
        import(`https://www.gstatic.com/firebasejs/${V}/firebase-app.js`),
        import(`https://www.gstatic.com/firebasejs/${V}/firebase-firestore.js`)
      ]);
      const fs = getFirestore(initializeApp(FB));
      const [ps, cs, ts] = await Promise.all([getDocs(collection(fs, "products")), getDoc(doc(fs, "chart", "main")), getDocs(collection(fs, "team"))]);
      const products = ps.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (a.order || 0) - (b.order || 0));
      if (!products.length) return "none";
      const c = cs.exists() ? cs.data() : null;
      const D = {
        products: products.map(({ id, name, price, img, active, desc, link, rating, stock }) => ({ id, name, price, img, desc: desc || "", link: link || "", rating: rating == null ? null : Number(rating), stock: stock == null ? null : Number(stock), active: active !== false })),
        chart: { rows: (c && c.rows) || [] },
        team: ts.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (a.order || 0) - (b.order || 0)).map(({ id, name, position, photo }) => ({ id, name, position: position || "", photo: photo || "" })),
        updated: c && c.updatedAt ? new Date(c.updatedAt).toLocaleDateString("id-ID", { month: "long", year: "numeric" }) : ""
      };
      localStorage.setItem(TS, String(Date.now()));
      if (JSON.stringify(read(KEY)) === JSON.stringify(D)) return "same";
      localStorage.setItem(KEY, JSON.stringify(D));
      const cartChanged = syncCart(D);
      const r = apply(D, true);
      if ((r === "reload" || cartChanged) && Date.now() - (Number(sessionStorage.getItem(RL)) || 0) > 10000) {
        sessionStorage.setItem(RL, String(Date.now()));
        return "reload";
      }
      return "updated";
    } catch (e) { return "none"; /* offline / belum diisi: web tampil seperti biasa */ }
  }

  // Data awal: cache terakhir, atau solvera-data.js (opsional) sebagai cadangan
  const D0 = read(KEY) || window.SOLVERA_DATA || null;
  syncCart(D0);                       // sebelum scripts.js membaca keranjang
  document.addEventListener("DOMContentLoaded", () => {   // sebelum scripts.js mengikat tombol
    if (D0) apply(D0, false);
    refresh();
  });
})();


// =====================================================================
// PENGINGAT KERANJANG (tanpa login, gratis; hanya bekerja saat web terbuka)
// Atur waktunya di sini:
// =====================================================================
(function () {
  const IDLE_MS = 60 * 1000;          // muncul kalau pengunjung diam selama ini
  const SNOOZE_MS = 30 * 60 * 1000;   // setelah ditutup, tidak muncul lagi selama ini
  const SNOOZE = "solveraRemindSnooze", SEEN = "solveraRemindSeen";
  const rp = n => "Rp " + Number(n).toLocaleString("id-ID");

  function cartInfo() {
    try {
      const c = JSON.parse(localStorage.getItem("solveraCart") || "[]");
      let n = 0, total = 0;
      c.forEach(i => { const q = Number(i.quantity ?? i.qty) || 1; n += q; total += (Number(i.price) || 0) * q; });
      return { n, total };
    } catch (e) { return { n: 0, total: 0 }; }
  }

  document.addEventListener("DOMContentLoaded", () => {
    if (!document.getElementById("cartBtn")) return;
    let last = Date.now(), el = null;
    ["click", "scroll", "keydown", "touchstart"].forEach(ev =>
      window.addEventListener(ev, () => { last = Date.now(); }, { passive: true }));

    function snoozed() { return Date.now() < (Number(localStorage.getItem(SNOOZE)) || 0); }
    function hide() { if (el) { el.remove(); el = null; } }

    function show(info) {
      if (!document.getElementById("slv-remind-style")) {
        const st = document.createElement("style");
        st.id = "slv-remind-style";
        st.textContent =
          "#slv-remind{position:fixed;left:12px;right:12px;bottom:16px;max-width:440px;margin:0 auto;z-index:99997;background:#223327;color:#fff;border-radius:16px;padding:14px 16px;box-shadow:0 10px 30px rgba(0,0,0,.3);font:600 13px/1.4 system-ui,sans-serif}" +
          "#slv-remind .t{margin-right:22px}#slv-remind .t b{color:#8AFFB1}" +
          "#slv-remind .b{display:flex;gap:8px;margin-top:10px}" +
          "#slv-remind a,#slv-remind button{font:800 12px system-ui,sans-serif;border-radius:10px;padding:9px 12px;cursor:pointer;text-decoration:none;border:0}" +
          "#slv-remind a{background:#8AFFB1;color:#223327}#slv-remind .v{background:transparent;color:#fff;border:1px solid rgba(255,255,255,.4)}" +
          "#slv-remind .x{position:absolute;top:8px;right:10px;background:transparent;color:#fff;font-size:18px;padding:0;line-height:1}";
        document.head.appendChild(st);
      }
      el = document.createElement("div");
      el.id = "slv-remind";
      const t = document.createElement("div"); t.className = "t";
      t.append("Kamu masih punya ");
      const b = document.createElement("b"); b.textContent = info.n + " barang"; t.append(b);
      t.append(" di keranjang (" + rp(info.total) + "). Yuk selesaikan pesananmu.");
      const row = document.createElement("div"); row.className = "b";
      const go = document.createElement("a"); go.href = "checkout.html"; go.textContent = "Lanjut checkout";
      const view = document.createElement("button"); view.className = "v"; view.textContent = "Lihat keranjang";
      view.onclick = () => { hide(); document.getElementById("cartBtn").click(); };
      const x = document.createElement("button"); x.className = "x"; x.setAttribute("aria-label", "Tutup"); x.textContent = "\u00d7";
      x.onclick = () => { localStorage.setItem(SNOOZE, String(Date.now() + SNOOZE_MS)); hide(); };
      row.append(go, view);
      el.append(t, row, x);
      document.body.appendChild(el);
    }

    function check(force) {
      const info = cartInfo();
      if (!info.n) { hide(); return; }
      if (el || snoozed()) return;
      const drawer = document.getElementById("cartModal");
      if (drawer && drawer.classList.contains("active")) return;
      if (force || Date.now() - last >= IDLE_MS) show(info);
    }

    // Pengunjung yang kembali dengan keranjang berisi: ingatkan sekali di awal sesi
    if (!sessionStorage.getItem(SEEN)) {
      sessionStorage.setItem(SEEN, "1");
      if (cartInfo().n) setTimeout(() => check(true), 3000);
    }
    setInterval(() => check(false), 10000);

    // Judul tab berubah saat pengunjung pindah tab
    const baseTitle = document.title;
    document.addEventListener("visibilitychange", () => {
      const n = cartInfo().n;
      document.title = document.hidden && n ? "(" + n + ") Keranjangmu menunggu \u00b7 SOLV\u00c8RA" : baseTitle;
    });
  });
})();
