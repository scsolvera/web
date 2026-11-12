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
    if (top) top.textContent = (v / 1e6).toFixed(1).replace(/\.0$/, "") + " Jt";
    const tip = g.querySelector(".chart-tooltip");
    if (tip) tip.innerHTML = r.month + ':<br class="md:hidden"> ' + rp(v);
    const lbl = g.querySelector(".bar-label-holo");
    if (lbl) lbl.textContent = String(r.month).slice(0, 3);
  }

  // live=false: sebelum scripts.js jalan (boleh ubah struktur).
  // live=true : data baru datang belakangan; kalau struktur harus berubah, minta reload.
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
    return "ok";
  }

  async function fetchFresh() {
    if (Date.now() - (Number(localStorage.getItem(TS)) || 0) < 60000 && read(KEY)) return;
    try {
      const [{ initializeApp }, { getFirestore, collection, getDocs, doc, getDoc }] = await Promise.all([
        import(`https://www.gstatic.com/firebasejs/${V}/firebase-app.js`),
        import(`https://www.gstatic.com/firebasejs/${V}/firebase-firestore.js`)
      ]);
      const fs = getFirestore(initializeApp(FB));
      const [ps, cs] = await Promise.all([getDocs(collection(fs, "products")), getDoc(doc(fs, "chart", "main"))]);
      const products = ps.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (a.order || 0) - (b.order || 0));
      if (!products.length) return;
      const c = cs.exists() ? cs.data() : null;
      const D = {
        products: products.map(({ id, name, price, img, active, desc, link, rating }) => ({ id, name, price, img, desc: desc || "", link: link || "", rating: rating == null ? null : Number(rating), active: active !== false })),
        chart: { rows: (c && c.rows) || [] },
        updated: c && c.updatedAt ? new Date(c.updatedAt).toLocaleDateString("id-ID", { month: "long", year: "numeric" }) : ""
      };
      localStorage.setItem(TS, String(Date.now()));
      if (JSON.stringify(read(KEY)) === JSON.stringify(D)) return;
      localStorage.setItem(KEY, JSON.stringify(D));
      const cartChanged = syncCart(D);
      const r = apply(D, true);
      if ((r === "reload" || cartChanged) && Date.now() - (Number(sessionStorage.getItem(RL)) || 0) > 10000) {
        sessionStorage.setItem(RL, String(Date.now()));
        location.reload();
      }
    } catch (e) { /* offline / belum diisi: web tampil seperti biasa */ }
  }

  // Data awal: cache terakhir, atau solvera-data.js (opsional) sebagai cadangan
  const D0 = read(KEY) || window.SOLVERA_DATA || null;
  syncCart(D0);                       // sebelum scripts.js membaca keranjang
  document.addEventListener("DOMContentLoaded", () => {   // sebelum scripts.js mengikat tombol
    if (D0) apply(D0, false);
    fetchFresh();
  });
})();