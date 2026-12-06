/* TRANSUMLINE extras: mode terang/gelap, tukar titik, riwayat & favorit,
   bagikan rute, pasang aplikasi, dan "pakai lokasi saya".
   Dimuat di <head> SETELAH meta theme-color. Memakai fungsi/variabel dari script utama di index.html
   (pair1, pair2, processSearch, findShortestRoute, optionsFor, stopCoord, haversine, allStops). */
(function () {
  'use strict';

  var KEY = { theme: 'transumline:theme', hist: 'transumline:history', fav: 'transumline:fav' };
  function load(k, d) { try { var v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } }
  function save(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }

  /* ---------- Tema (jalan langsung agar tidak berkedip) ---------- */
  var theme = load(KEY.theme, 'dark') === 'light' ? 'light' : 'dark';
  function applyTheme(t) {
    document.documentElement.setAttribute('data-theme', t);
    var m = document.querySelector('meta[name="theme-color"]');
    if (m) m.setAttribute('content', t === 'dark' ? '#0F2A1D' : '#E3EED4');
  }
  applyTheme(theme);

  /* ---------- Pasang aplikasi: event bisa muncul sebelum halaman siap ---------- */
  var deferred = null, installBtn = null;
  var isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  function isStandalone() { return (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true; }
  function syncInstall() { if (installBtn) installBtn.hidden = isStandalone() || !(deferred || isIOS); }
  window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); deferred = e; syncInstall(); });
  window.addEventListener('appinstalled', function () { deferred = null; syncInstall(); });

  /* ---------- Util ---------- */
  var P = {
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    moon: '<path d="M21 12.8A9 9 0 1111.2 3a7 7 0 009.8 9.8z"/>',
    swap: '<path d="M7 4v16m0 0l-3-3m3 3l3-3M17 20V4m0 0l-3 3m3-3l3 3"/>',
    install: '<path d="M12 3v12m0 0l-4-4m4 4l4-4M5 21h14"/>',
    loc: '<circle cx="12" cy="12" r="3.5"/><circle cx="12" cy="12" r="8"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3"/>',
    star: '<path d="M12 3l2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.8 6.2 20.9l1.1-6.5L2.6 9.8l6.5-.9z"/>',
    link: '<path d="M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1M14 10a4 4 0 00-5.7 0l-3 3a4 4 0 005.7 5.7l1-1"/>',
    chat: '<path d="M21 12a8 8 0 01-11.8 7L3 21l2-5.2A8 8 0 1121 12z"/>',
    bus: '<path d="M6 17V6a2 2 0 012-2h8a2 2 0 012 2v11M4 11h16M5 17h14M8 20v-3m8 3v-3"/><circle cx="8.5" cy="14" r=".6"/><circle cx="15.5" cy="14" r=".6"/>',
    pin: '<path d="M12 21s7-6.2 7-11a7 7 0 10-14 0c0 4.8 7 11 7 11z"/><circle cx="12" cy="10" r="2.5"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    coin: '<circle cx="12" cy="12" r="9"/><path d="M14.5 9.5c-.5-1-1.5-1.5-2.5-1.5-1.5 0-2.5.8-2.5 2s1 1.7 2.5 2 2.5.8 2.5 2-1 2-2.5 2c-1 0-2-.5-2.5-1.5M12 6.5v1.5m0 8v1.5"/>'
  };
  function svg(p, s) {
    s = s || 20;
    return '<svg viewBox="0 0 24 24" width="' + s + '" height="' + s + '" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + p + '</svg>';
  }
  function el(tag, cls, text, attrs) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    if (attrs) for (var k in attrs) n.setAttribute(k, attrs[k]);
    return n;
  }
  function fmtDist(m) { return m >= 1000 ? (m / 1000).toFixed(1).replace('.', ',') + ' km' : Math.round(m) + ' m'; }

  var toastEl, toastTimer;
  function toast(msg, ms) {
    toastEl.textContent = msg;
    toastEl.classList.add('on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove('on'); }, ms || 3500);
  }

  /* ---------- Riwayat & favorit ---------- */
  var cur = null;               // rute yang sedang tampil: {s, d}
  var histBox, favBtn;
  function same(a, b) { return a[0] === b[0] && a[1] === b[1]; }
  function getList(k) { return load(k, []).filter(function (p) { return Array.isArray(p) && allStops.has(p[0]) && allStops.has(p[1]); }); }
  function isFav(s, d) { return getList(KEY.fav).some(function (p) { return same(p, [s, d]); }); }
  function addHistory(s, d) {
    var l = getList(KEY.hist).filter(function (p) { return !same(p, [s, d]); });
    l.unshift([s, d]);
    save(KEY.hist, l.slice(0, 8));
  }
  function toggleFav(s, d) {
    var l = getList(KEY.fav), i = -1;
    l.forEach(function (p, n) { if (same(p, [s, d])) i = n; });
    if (i >= 0) l.splice(i, 1); else l.unshift([s, d]);
    save(KEY.fav, l.slice(0, 20));
    toast(i >= 0 ? 'Dihapus dari favorit' : 'Ditambahkan ke favorit', 2000);
    syncFav(); renderHist();
  }
  function syncFav() { if (favBtn) favBtn.classList.toggle('on', !!cur && isFav(cur.s, cur.d)); }
  function runPair(s, d) { pair1.start.value = s; pair1.dest.value = d; processSearch(1); }

  function section(title, list, clearable) {
    if (!list.length) return;
    var head = el('div', 'tx-hhead');
    head.appendChild(el('span', '', title));
    if (clearable) {
      var c = el('button', 'tx-link', 'Hapus', { type: 'button' });
      c.onclick = function () { save(KEY.hist, []); renderHist(); };
      head.appendChild(c);
    }
    histBox.appendChild(head);
    list.forEach(function (p) {
      var row = el('div', 'tx-hrow');
      var go = el('button', 'tx-hgo', p[0] + ' → ' + p[1], { type: 'button' });
      go.onclick = function () { runPair(p[0], p[1]); };
      var st = el('button', 'tx-hstar' + (isFav(p[0], p[1]) ? ' on' : ''), null, { type: 'button', 'aria-label': 'Favorit' });
      st.innerHTML = svg(P.star, 18);
      st.onclick = function () { toggleFav(p[0], p[1]); };
      row.appendChild(go); row.appendChild(st);
      histBox.appendChild(row);
    });
  }
  function renderHist() {
    var fav = getList(KEY.fav), hist = getList(KEY.hist);
    histBox.textContent = '';
    histBox.hidden = !fav.length && !hist.length;
    section('★ Favorit', fav, false);
    section('Terakhir dicari', hist, true);
  }

  /* ---------- Bagikan ---------- */
  function shareUrl() {
    var u = new URL(location.href);
    u.search = ''; u.hash = '';
    u.searchParams.set('dari', cur.s); u.searchParams.set('ke', cur.d);
    return u.toString();
  }
  function shareWA() {
    if (!cur) return;
    var fare = document.getElementById('fareEstimate').textContent;
    var text = 'Rute angkot Cimahi: ' + cur.s + ' → ' + cur.d + '\nPerkiraan tarif ' + fare + '\n' + shareUrl();
    window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank', 'noopener');
  }
  function copyLink() {
    if (!cur) return;
    var u = shareUrl();
    function done() { toast('Link rute disalin'); }
    function fallback() {
      var t = el('textarea'); t.value = u; t.style.cssText = 'position:fixed;opacity:0';
      document.body.appendChild(t); t.select();
      try { document.execCommand('copy'); done(); } catch (e) { toast('Gagal menyalin link'); }
      t.remove();
    }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(u).then(done, fallback); else fallback();
  }

  /* ---------- Lokasi saya -> titik awal otomatis ---------- */
  var locBtn;
  function useMyLocation() {
    if (!navigator.geolocation) return toast('Browser ini tidak mendukung fitur lokasi.');
    if (!window.isSecureContext) return toast('Fitur lokasi hanya berfungsi di HTTPS.');
    var lab = locBtn.querySelector('span');
    locBtn.disabled = true; lab.textContent = 'Mencari lokasi...';
    function reset() { locBtn.disabled = false; lab.textContent = 'Pakai lokasi saya'; }
    navigator.geolocation.getCurrentPosition(function (pos) {
      reset();
      var me = [pos.coords.latitude, pos.coords.longitude], best = null;
      optionsFor(pair1.dest.value).list.forEach(function (n) {
        var m = haversine(me, stopCoord(n));
        if (!best || m < best.m) best = { n: n, m: m };
      });
      if (!best) return toast('Tidak ada titik yang cocok.');
      pair1.start.value = best.n;
      toast('Titik awal: ' + best.n + ' (±' + fmtDist(best.m) + ')' + (best.m > 5000 ? '. Kamu cukup jauh dari halte terdekat.' : ''), 4500);
    }, function (err) {
      reset();
      toast(err.code === 1 ? 'Izin lokasi ditolak. Aktifkan izin lokasi untuk situs ini.'
          : err.code === 3 ? 'Waktu pencarian lokasi habis. Coba lagi di tempat terbuka.'
          : 'Lokasi tidak tersedia. Pastikan GPS aktif.', 5000);
    }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 });
  }

  /* ---------- Detail Rute bergaya tiket ---------- */
  var SPEED_KMH = 20, TRANSIT_MIN = 5;   // dasar estimasi waktu tempuh; sesuaikan dengan kondisi lapangan
  function fmtKm(m) { return (m / 1000).toLocaleString('id-ID', { maximumFractionDigits: 1 }); }
  function fmtRp(n) { return 'Rp ' + n.toLocaleString('id-ID'); }
  function stat(icon, text) { return '<div class="tx-t-stat">' + svg(icon, 18) + '<span>' + text + '</span></div>'; }
  function renderTicket(r) {
    var box = document.getElementById('routeDetailsContent');
    if (!box || !r || !r.legs) return;
    var legs = r.legs, transits = legs.length - 1;
    var mins = Math.max(1, Math.round(r.distance / 1000 / SPEED_KMH * 60 + transits * TRANSIT_MIN));
    var h = '<div class="tx-t">';
    legs.forEach(function (l, i) {
      var st = l.route.stops, dir = st[st.indexOf(l.from) < st.indexOf(l.to) ? st.length - 1 : 0];
      h += '<div class="tx-t-item"><div class="tx-t-lbl">' + (i === 0 ? 'Dari' : 'Pindah ke angkot ' + (i + 1)) + '</div><div class="tx-t-name">' + escHtml(l.from) + '</div></div>';
      h += '<div class="tx-t-leg" style="--c:' + l.route.colorHex + '">' +
           '<div class="tx-t-route"><b>' + escHtml(l.route.name) + '</b><span class="tx-t-color"><i style="background:' + l.route.colorHex + '"></i>' + escHtml(l.route.color) + '</span></div>' +
           '<div class="tx-t-meta">±' + fmtKm(l.distance) + ' km · ' + fmtRp(l.fare) + ' · arah ' + escHtml(dir) + '</div>' +
           '<details><summary>Melewati ' + l.path.length + ' titik</summary><p>' + l.path.map(function (n) { return escHtml(n); }).join(' → ') + '</p></details></div>';
    });
    h += '<div class="tx-t-item end"><div class="tx-t-lbl">Tujuan</div><div class="tx-t-name">' + escHtml(legs[legs.length - 1].to) + '</div></div></div>';
    h += '<div class="tx-t-sum"><div><div class="tx-t-lbl">Naik</div><div class="tx-t-big">' + legs.length + ' Angkot</div></div>' + svg(P.bus, 44) +
         '<div class="tx-t-r"><div class="tx-t-lbl">Transit</div><div class="tx-t-big">' + (transits ? transits + 'x' : 'Langsung') + '</div></div></div>' +
         '<div class="tx-t-stats">' + stat(P.pin, '±' + fmtKm(r.distance) + ' km') + stat(P.clock, '±' + mins + ' menit') + stat(P.coin, fmtRp(r.fare)) + '</div>' +
         '<button type="button" class="tx-t-btn" id="txMapBtn">Lihat di Peta</button>';
    box.innerHTML = h;
    document.getElementById('txMapBtn').onclick = function () {
      document.getElementById('map').scrollIntoView({ behavior: 'smooth', block: 'center' });
    };
  }

  /* ---------- Pasang UI setelah script utama selesai ---------- */
  function swap(p) { var a = p.start.value; p.start.value = p.dest.value; p.dest.value = a; }

  document.addEventListener('DOMContentLoaded', function () {
    toastEl = el('div', 'tx-toast', null, { role: 'status', 'aria-live': 'polite' });
    document.body.appendChild(toastEl);

    // Tombol melayang: pasang aplikasi + tema
    var fab = el('div', 'tx-fab');
    installBtn = el('button', 'tx-round', null, { type: 'button', hidden: '', title: 'Pasang aplikasi', 'aria-label': 'Pasang aplikasi ke perangkat' });
    installBtn.innerHTML = svg(P.install);
    installBtn.onclick = function () {
      if (deferred) { deferred.prompt(); deferred.userChoice.then(function () { deferred = null; syncInstall(); }); }
      else toast('Di iPhone/iPad: ketuk ikon Bagikan di Safari, lalu pilih "Tambah ke Layar Utama".', 7000);
    };
    var themeBtn = el('button', 'tx-round', null, { type: 'button' });
    function syncTheme() {
      themeBtn.innerHTML = svg(theme === 'dark' ? P.sun : P.moon);
      var label = theme === 'dark' ? 'Ganti ke mode terang' : 'Ganti ke mode gelap';
      themeBtn.setAttribute('aria-label', label); themeBtn.title = label;
    }
    themeBtn.onclick = function () { theme = theme === 'dark' ? 'light' : 'dark'; save(KEY.theme, theme); applyTheme(theme); syncTheme(); };
    syncTheme();
    fab.appendChild(installBtn); fab.appendChild(themeBtn);
    document.body.appendChild(fab);
    syncInstall();

    // Layar 1: baris "Pakai lokasi saya" + tombol tukar
    var row = el('div', 'tx-row');
    locBtn = el('button', 'tx-loc', null, { type: 'button' });
    locBtn.innerHTML = svg(P.loc, 18) + '<span>Pakai lokasi saya</span>';
    locBtn.onclick = useMyLocation;
    var swap1 = el('button', 'tx-swap', null, { type: 'button', 'aria-label': 'Tukar titik awal dan tujuan' });
    swap1.innerHTML = svg(P.swap);
    swap1.onclick = function () { swap(pair1); };
    row.appendChild(locBtn); row.appendChild(swap1);
    document.getElementById('startSelect1').after(row);

    // Layar 2: lingkaran panah jadi tombol tukar, lalu cari ulang
    var arrow = document.getElementById('startSelect2').parentElement.querySelector(':scope > .absolute');
    if (arrow) {
      arrow.innerHTML = svg(P.swap, 18);
      arrow.style.pointerEvents = 'auto'; arrow.style.cursor = 'pointer';
      arrow.setAttribute('role', 'button'); arrow.setAttribute('tabindex', '0');
      arrow.setAttribute('aria-label', 'Tukar titik awal dan tujuan');
      var doSwap = function () { swap(pair2); if (pair2.start.value && pair2.dest.value) processSearch(2); };
      arrow.onclick = doSwap;
      arrow.onkeydown = function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); doSwap(); } };
    }

    // Layar 2: favorit, WhatsApp, salin link
    var updateBtn = document.querySelector('button[onclick="processSearch(2)"]');
    var actions = el('div', 'tx-actions');
    favBtn = el('button', 'tx-act', null, { type: 'button' });
    favBtn.innerHTML = svg(P.star, 16) + '<span>Favorit</span>';
    favBtn.onclick = function () { if (cur) toggleFav(cur.s, cur.d); };
    var wa = el('button', 'tx-act', null, { type: 'button' });
    wa.innerHTML = svg(P.chat, 16) + '<span>WhatsApp</span>';
    wa.onclick = shareWA;
    var cp = el('button', 'tx-act', null, { type: 'button' });
    cp.innerHTML = svg(P.link, 16) + '<span>Salin Link</span>';
    cp.onclick = copyLink;
    actions.appendChild(favBtn); actions.appendChild(wa); actions.appendChild(cp);
    updateBtn.after(actions);

    // Layar 1: kotak riwayat & favorit
    histBox = el('div', 'tx-hist', null, { hidden: '' });
    document.getElementById('errorText1').after(histBox);
    renderHist();

    // Catat riwayat tiap pencarian yang berhasil
    var orig = window.processSearch;
    window.processSearch = async function (n) {
      var p = n === 1 ? pair1 : pair2, s = p.start.value, d = p.dest.value;
      await orig(n);
      if (s && d && !findShortestRoute(s, d).error) {
        cur = { s: s, d: d };
        addHistory(s, d); renderHist(); syncFav();
      }
    };

    // Detail Rute bergaya tiket (menggantikan daftar bawaan setelah renderResults)
    var origRender = window.renderResults;
    window.renderResults = function (r) { origRender(r); renderTicket(r); };

    // Buka rute dari link bagikan: ?dari=...&ke=...
    var q = new URLSearchParams(location.search), s0 = q.get('dari'), d0 = q.get('ke');
    if (s0 && d0 && s0 !== d0 && allStops.has(s0) && allStops.has(d0)) setTimeout(function () { runPair(s0, d0); }, 2700);
  });
})();
