<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Tiệm Đóng Sách</title>
  <link id="faviconLink" rel="icon" type="image/png" href="/Mine-epub.PNG" />
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Be+Vietnam+Pro:wght@400;500;600;700;800&family=Caveat:wght@600;700&family=Cinzel:wght@600;700&family=Cormorant+Garamond:ital,wght@0,600;0,700;1,600;1,700&family=Dancing+Script:wght@600;700&family=Lora:ital,wght@0,500;0,600;0,700;1,500;1,600&family=Mali:wght@500;600;700&family=Montserrat:wght@500;600;700&family=Noto+Serif:ital,wght@0,600;0,700;1,700&family=Nunito:wght@600;700;800&family=Oswald:wght@500;600;700&family=Playfair+Display:ital,wght@0,600;0,700;1,600;1,700&family=Quicksand:wght@600;700&display=swap" rel="stylesheet" />
  <style>
    :root {
      --bg-outer: #d6e0d8;
      --bg-sheet: #dce5de;
      --card: #ffffff;
      --green: #1d4d3b;
      --green-dark: #14382b;
      --green-soft: #e6efe9;
      --red-awning: #b8332a;
      --wood: #7c4a27;
      --wood-dark: #5e361b;
      --text: #222624;
      --muted: #5e6661;
      --border: #d7dbd6;
      --err: #b8332a;
      --ok: #1d4d3b;
      --warn-bg: #fff8eb;
      --warn-border: #e5be73;
      --warn-text: #7c510a;
      --radius: 12px;
      --shadow: 0 12px 32px rgba(18, 36, 28, 0.12);
      --shadow-card: 0 4px 16px rgba(18, 36, 28, 0.06);
    }

    * { box-sizing: border-box; }

    body {
      margin: 0;
      min-height: 100vh;
      background: var(--bg-outer);
      color: var(--text);
      font-family: "Be Vietnam Pro", system-ui, -apple-system, sans-serif;
      display: flex;
      justify-content: center;
      padding: 0 0 88px;
      -webkit-font-smoothing: antialiased;
    }

    .app-shell {
      width: 100%;
      max-width: 480px;
      min-height: 100vh;
      background: var(--bg-sheet);
      box-shadow: var(--shadow);
      display: flex;
      flex-direction: column;
      position: relative;
    }

    /* Top bar */
    .topbar {
      background: var(--green);
      color: #fff;
      padding: 14px 16px;
      display: flex;
      align-items: center;
      gap: 12px;
      position: sticky;
      top: 0;
      z-index: 40;
    }
    .back-btn {
      width: 34px;
      height: 34px;
      border-radius: 999px;
      border: 1px solid rgba(255,255,255,0.28);
      background: rgba(255,255,255,0.08);
      color: #fff;
      display: grid;
      place-items: center;
      cursor: pointer;
      flex-shrink: 0;
      font-size: 1rem;
    }
    .back-btn.hidden { visibility: hidden; pointer-events: none; }
    .topbar-title { margin: 0; font-size: 1.05rem; font-weight: 700; line-height: 1.2; }
    .topbar-sub { margin: 2px 0 0; font-size: 0.76rem; opacity: 0.85; }

    /* Awning stripe */
    .awning {
      height: 16px;
      background:
        radial-gradient(circle at 14px 0, var(--red-awning) 13px, transparent 13.5px) 0 0 / 28px 16px repeat-x,
        var(--bg-sheet);
    }

    .content {
      padding: 16px 16px 24px;
      flex: 1;
    }

    .card {
      background: var(--card);
      border: 1px solid var(--border);
      border-radius: var(--radius);
      padding: 16px;
      margin-bottom: 14px;
      box-shadow: var(--shadow-card);
    }

    /* Home hero OUTSIDE receipt card */
    .home-hero {
      text-align: left;
      margin: 2px 0 16px;
      padding: 0 4px;
    }
    .home-hero h2 {
      margin: 0 0 6px;
      font-size: 1.5rem;
      font-weight: 800;
      color: #17231d;
      letter-spacing: -0.02em;
      line-height: 1.2;
    }
    .home-hero p {
      margin: 0;
      font-size: 0.9rem;
      color: #46504b;
      line-height: 1.48;
    }

    /* Receipt card with scalloped top & bottom edge */
    .receipt-card {
      background: #ffffff;
      border-left: 1px solid #d5dbd6;
      border-right: 1px solid #d5dbd6;
      padding: 20px 16px 22px;
      margin: 14px 0 22px;
      box-shadow: 0 10px 24px rgba(18, 36, 28, 0.07);
      position: relative;
    }
    .receipt-card::before,
    .receipt-card::after {
      content: "";
      position: absolute;
      left: -1px;
      right: -1px;
      height: 10px;
      background-repeat: repeat-x;
    }
    .receipt-card::before {
      top: -10px;
      background-image: radial-gradient(circle at 8px 10px, #ffffff 7px, transparent 7.5px);
      background-size: 16px 10px;
    }
    .receipt-card::after {
      bottom: -10px;
      background-image: radial-gradient(circle at 8px 0, #ffffff 7px, transparent 7.5px);
      background-size: 16px 10px;
      filter: drop-shadow(0 2px 1px rgba(18, 36, 28, 0.05));
    }

    .receipt-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      border-bottom: 1.5px solid #2b332f;
      padding-bottom: 10px;
      margin-bottom: 14px;
      font-size: 0.78rem;
      font-weight: 700;
      letter-spacing: 0.06em;
      color: var(--muted);
    }
    .receipt-no { color: var(--red-awning); font-variant-numeric: tabular-nums; }

    label.field-label {
      display: block;
      font-size: 0.82rem;
      font-weight: 700;
      margin-bottom: 6px;
      color: var(--text);
    }

    .url-row { display: flex; gap: 8px; margin-bottom: 14px; }
    input[type="text"], input[type="url"], input[type="password"], input[type="number"] {
      width: 100%;
      padding: 10px 12px;
      border: 1.5px solid var(--border);
      border-radius: 8px;
      font-family: inherit;
      font-size: 0.92rem;
      background: #fff;
      color: var(--text);
      outline: none;
    }
    input:focus { border-color: var(--green); }

    .btn {
      width: 100%;
      padding: 12px 16px;
      border-radius: 8px;
      border: none;
      font-family: inherit;
      font-size: 0.95rem;
      font-weight: 700;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
    }
    .btn-primary { background: var(--green); color: #fff; }
    .btn-primary:hover { background: var(--green-dark); }
    .btn-secondary {
      background: #fff;
      color: var(--green);
      border: 1.5px solid var(--green);
      width: auto;
      padding: 10px 14px;
      border-radius: 8px;
      font-weight: 700;
      cursor: pointer;
      white-space: nowrap;
    }
    .btn-outline-full {
      background: #fff;
      color: var(--text);
      border: 1.5px solid var(--border);
      margin-top: 8px;
    }
    .btn-danger-outline {
      background: #fff;
      color: var(--err);
      border: 1.5px solid #e6b5b2;
    }
    .btn:disabled { opacity: 0.55; cursor: not-allowed; }

    /* Bookshelf section with wooden plank */
    .shelf-section {
      background: rgba(255, 255, 255, 0.55);
      border: 1px solid rgba(29, 77, 59, 0.12);
      border-radius: 14px;
      padding: 14px 12px 12px;
    }
    .shelf-title {
      margin: 0 0 4px;
      font-size: 1.12rem;
      font-weight: 800;
      color: #1f2e27;
    }
    .shelf-sub {
      margin: 0 0 12px;
      font-size: 0.8rem;
      color: #4f5b55;
    }
    .shelf-stage {
      position: relative;
      padding-bottom: 10px;
    }
    .shelf-grid {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 12px;
      padding: 0 6px;
      position: relative;
      z-index: 2;
    }
    .shelf-item {
      aspect-ratio: 512 / 800;
      border-radius: 6px;
      overflow: hidden;
      border: 1px solid rgba(0,0,0,0.08);
      background: #e9e6de;
      cursor: pointer;
      box-shadow: 0 6px 12px rgba(18, 36, 28, 0.18);
      transition: transform 0.15s ease;
    }
    .shelf-item:hover { transform: translateY(-2px); }
    .shelf-item img { width: 100%; height: 100%; object-fit: cover; display: block; }
    .shelf-plank {
      height: 12px;
      background: linear-gradient(180deg, var(--wood) 0%, var(--wood-dark) 100%);
      border-radius: 3px;
      box-shadow: 0 6px 10px rgba(34, 22, 12, 0.25);
      margin-top: -4px;
      position: relative;
      z-index: 1;
    }

    /* Animated open book loader (smooth open/close flip) */
    .book-loader {
      width: 132px;
      height: 86px;
      margin: 10px auto 18px;
      position: relative;
      perspective: 800px;
    }
    .book-loader-cover {
      position: absolute;
      inset: 7px 0 0 0;
      background: var(--red-awning);
      border-radius: 7px;
      box-shadow: 0 10px 20px rgba(18, 36, 28, 0.18);
    }
    .book-loader-spine {
      position: absolute;
      left: 50%;
      bottom: -3px;
      transform: translateX(-50%);
      width: 20px;
      height: 9px;
      background: #8b221b;
      border-radius: 0 0 4px 4px;
    }
    .book-loader-pages {
      position: absolute;
      inset: 0 6px 6px 6px;
      display: grid;
      grid-template-columns: 1fr 1fr;
      background: #fdfcf8;
      border-radius: 4px;
      overflow: hidden;
      border: 1px solid #e0dbd0;
    }
    .book-page-static {
      padding: 11px 9px;
      display: flex;
      flex-direction: column;
      gap: 6px;
      background: linear-gradient(90deg, #f5f2ea 0%, #ffffff 82%, #e6e0d2 100%);
    }
    .book-page-static.right {
      background: linear-gradient(270deg, #f5f2ea 0%, #ffffff 82%, #e6e0d2 100%);
    }
    .line-mock {
      height: 4px;
      border-radius: 2px;
      background: #d8d2c5;
    }
    .line-mock.short { width: 62%; }
    .book-leaf {
      position: absolute;
      top: 0;
      bottom: 6px;
      left: 50%;
      width: calc(50% - 6px);
      transform-origin: left center;
      transform-style: preserve-3d;
      background: #ffffff;
      border: 1px solid #e0dbd0;
      border-left: none;
      border-radius: 0 4px 4px 0;
      padding: 11px 9px;
      display: flex;
      flex-direction: column;
      gap: 6px;
      box-shadow: -2px 0 8px rgba(0,0,0,0.06);
      animation: leafSweep 1.6s ease-in-out infinite;
    }
    .book-leaf.d2 { animation-delay: 0.53s; }
    .book-leaf.d3 { animation-delay: 1.06s; }
    @keyframes leafSweep {
      0% { transform: rotateY(0deg); }
      45% { transform: rotateY(-165deg); }
      55% { transform: rotateY(-165deg); }
      100% { transform: rotateY(0deg); }
    }

    .step-list { list-style: none; padding: 0; margin: 14px 0; }
    .step-item {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 9px 0;
      border-bottom: 1px dashed var(--border);
      font-size: 0.88rem;
    }
    .step-state { font-weight: 700; color: var(--muted); font-size: 0.8rem; }
    .step-state.done { color: var(--ok); }
    .step-state.active { color: var(--red-awning); }

    /* Book summary header */
    .status-banner {
      font-size: 0.84rem;
      font-weight: 700;
      color: var(--green);
      margin-bottom: 10px;
    }
    .book-summary { display: flex; gap: 14px; align-items: flex-start; }
    .cover-box { width: 104px; flex-shrink: 0; text-align: center; }
    .cover-thumb {
      width: 104px;
      aspect-ratio: 512 / 800;
      border-radius: 6px;
      border: 1px solid rgba(0,0,0,0.08);
      overflow: hidden;
      background: repeating-linear-gradient(
        -45deg,
        #f2f1ed,
        #f2f1ed 8px,
        #e4e2da 8px,
        #e4e2da 16px
      );
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 0.8rem;
      font-weight: 700;
      color: var(--muted);
      box-shadow: 0 4px 10px rgba(18, 36, 28, 0.12);
    }
    .cover-thumb img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
    }
    .cover-swap-btn {
      margin-top: 8px;
      width: 100%;
      padding: 7px 10px;
      border-radius: 8px;
      border: 1.5px solid var(--green);
      background: #ffffff;
      color: var(--green);
      font-family: inherit;
      font-size: 0.8rem;
      font-weight: 700;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 5px;
      transition: background 0.15s ease;
    }
    .cover-swap-btn:hover { background: var(--green-soft); }

    .book-meta { flex: 1; min-width: 0; }
    .book-meta h3 { margin: 0 0 2px; font-size: 1.05rem; }
    .book-author { font-size: 0.88rem; color: var(--muted); margin-bottom: 10px; }
    .kv-row {
      display: flex;
      justify-content: space-between;
      font-size: 0.84rem;
      padding: 4px 0;
      border-bottom: 1px dotted var(--border);
    }
    .kv-row span:first-child { color: var(--muted); }
    .kv-row span:last-child { font-weight: 700; font-variant-numeric: tabular-nums; }

    /* Tabs */
    .tabs {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      border-bottom: 1.5px solid var(--border);
      margin: 12px 0;
      background: #fff;
      border-radius: 10px 10px 0 0;
      overflow: hidden;
    }
    .tab-btn {
      padding: 10px 6px;
      border: none;
      background: transparent;
      font-family: inherit;
      font-size: 0.84rem;
      font-weight: 700;
      color: var(--muted);
      cursor: pointer;
      border-bottom: 2.5px solid transparent;
    }
    .tab-btn.active { color: var(--text); border-bottom-color: var(--red-awning); }

    .search-box { margin-bottom: 10px; }
    .range-row {
      display: flex;
      align-items: center;
      gap: 8px;
      margin-bottom: 8px;
      font-size: 0.84rem;
    }
    .range-row input { width: 72px; text-align: center; }
    .bulk-row { display: flex; justify-content: space-between; font-size: 0.82rem; margin-bottom: 8px; }
    .bulk-row button {
      border: none;
      background: none;
      color: var(--green);
      font-weight: 700;
      text-decoration: underline;
      cursor: pointer;
      padding: 0;
    }
    .ch-list {
      max-height: 320px;
      overflow: auto;
      border: 1px solid var(--border);
      border-radius: 8px;
      background: #fff;
    }
    .ch-row {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 9px 12px;
      border-bottom: 1px solid #f0eee8;
      font-size: 0.88rem;
      cursor: pointer;
    }
    .ch-row:last-child { border-bottom: none; }
    .ch-row input { accent-color: var(--green); width: 16px; height: 16px; }
    .ch-num { color: var(--muted); width: 28px; font-variant-numeric: tabular-nums; }

    /* Cover studio */
    .cover-preview-wrap {
      display: flex;
      justify-content: center;
      margin-bottom: 14px;
    }
    .cover-canvas-frame {
      width: 212px;
      aspect-ratio: 512 / 800;
      border-radius: 6px;
      overflow: hidden;
      border: 1px solid rgba(0,0,0,0.08);
      box-shadow: 0 10px 24px rgba(18, 36, 28, 0.16);
      background: #e9e6de;
      line-height: 0;
    }
    .cover-canvas-frame canvas {
      width: 100%;
      height: 100%;
      display: block;
    }
    .tpl-strip {
      display: flex;
      gap: 8px;
      overflow-x: auto;
      padding: 2px 2px 8px;
      margin-bottom: 14px;
      scrollbar-width: thin;
    }
    .tpl-tile {
      width: 52px;
      height: 81px;
      flex-shrink: 0;
      padding: 0;
      border-radius: 6px;
      border: 2px solid transparent;
      overflow: hidden;
      cursor: pointer;
      background: #f0eee8;
      display: grid;
      place-items: center;
      font-size: 0.68rem;
      line-height: 1.25;
      text-align: center;
      font-weight: 700;
      color: var(--green);
    }
    .tpl-tile.upload-tile {
      border: 1.5px dashed #9fb0a3;
      background: #f5f8f6;
      padding: 4px;
    }
    .tpl-tile.active {
      border-color: var(--red-awning);
      box-shadow: 0 0 0 2px rgba(184, 51, 42, 0.18);
    }
    .tpl-tile img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
    }

    /* Log terminal */
    .log-box {
      background: var(--green-dark);
      color: #cfe3d8;
      border-radius: 8px;
      padding: 14px;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 0.8rem;
      line-height: 1.6;
      max-height: 300px;
      overflow: auto;
    }

    /* Sticky bottom bar */
    .sticky-bar {
      position: fixed;
      bottom: 0;
      left: 50%;
      transform: translateX(-50%);
      width: 100%;
      max-width: 480px;
      background: #fff;
      border-top: 1.5px solid var(--border);
      padding: 10px 16px;
      display: flex;
      align-items: center;
      gap: 12px;
      z-index: 35;
    }
    .sticky-count { min-width: 96px; line-height: 1.2; }
    .sticky-count strong { display: block; font-size: 0.95rem; font-variant-numeric: tabular-nums; }
    .sticky-count span { font-size: 0.75rem; color: var(--muted); }

    /* Error stamp */
    .stamp {
      display: inline-block;
      border: 2.5px solid var(--red-awning);
      color: var(--red-awning);
      font-weight: 800;
      font-size: 0.82rem;
      padding: 4px 10px;
      letter-spacing: 0.08em;
      transform: rotate(-4deg);
      margin: 6px 0 12px;
    }

    /* Modal / Sheet */
    .sheet-backdrop {
      position: fixed;
      inset: 0;
      background: rgba(15, 23, 19, 0.55);
      display: flex;
      align-items: flex-end;
      justify-content: center;
      z-index: 60;
    }
    .sheet {
      width: 100%;
      max-width: 480px;
      background: #fff;
      border-radius: 16px 16px 0 0;
      padding: 18px 16px 26px;
      max-height: 90vh;
      overflow: auto;
    }
    .progress-bar {
      height: 10px;
      background: #e5e7eb;
      border-radius: 999px;
      overflow: hidden;
      margin: 8px 0;
    }
    .progress-fill {
      height: 100%;
      width: 0%;
      background: var(--green);
      transition: width 0.25s ease;
    }
    .delivered-stamp {
      border: 2.5px solid var(--red-awning);
      color: var(--red-awning);
      font-weight: 800;
      font-size: 0.8rem;
      padding: 2px 8px;
      transform: rotate(8deg);
    }
    .pw-box {
      background: var(--warn-bg);
      border: 1.5px solid var(--warn-border);
      border-radius: 8px;
      padding: 12px;
      margin-bottom: 12px;
      color: var(--warn-text);
      font-size: 0.86rem;
    }
    .hidden { display: none !important; }
  </style>
</head>
<body>
  <div class="app-shell">
    <header class="topbar">
      <button id="backBtn" class="back-btn hidden" type="button" aria-label="Quay lại">←</button>
      <div>
        <h1 class="topbar-title">Tiệm Đóng Sách</h1>
        <p class="topbar-sub">Dán link truyện, nhận sách EPUB</p>
      </div>
    </header>
    <div class="awning"></div>

    <main class="content">
      <!-- 1. HOME -->
      <section id="viewHome">
        <div class="home-hero">
          <h2>Bạn muốn đóng cuốn nào?</h2>
          <p>Điền phiếu, tiệm sẽ lấy bìa, tên truyện, tác giả và mục lục cho bạn.</p>
        </div>

        <div class="receipt-card">
          <div class="receipt-head">
            <span>PHIẾU LẤY TRUYỆN</span>
            <span class="receipt-no">SỐ 0127</span>
          </div>
          <form id="homeForm">
            <label class="field-label" for="urlInput">Link truyện</label>
            <div class="url-row">
              <input id="urlInput" type="url" required placeholder="https://..." autocomplete="off" />
              <button id="pasteBtn" type="button" class="btn-secondary">Dán</button>
            </div>
            <button id="fetchBtn" type="submit" class="btn btn-primary">Lấy sách</button>
          </form>
        </div>

        <div class="shelf-section">
          <h3 class="shelf-title">Trên kệ</h3>
          <p class="shelf-sub">Chọn nhanh một mẫu bìa có sẵn của tiệm</p>
          <div class="shelf-stage">
            <div class="shelf-grid">
              <div class="shelf-item" data-tpl="0"><img src="/covers/vintage-butterfly.png" alt="Bướm cổ điển" onerror="this.style.display='none'" /></div>
              <div class="shelf-item" data-tpl="1"><img src="/covers/frame-books.png" alt="Khung sách" onerror="this.style.display='none'" /></div>
              <div class="shelf-item" data-tpl="2"><img src="/covers/mirror-rabbits.png" alt="Thỏ gương" onerror="this.style.display='none'" /></div>
            </div>
            <div class="shelf-plank"></div>
          </div>
        </div>
      </section>

      <!-- 2. LOADING FETCH -->
      <section id="viewLoading" class="hidden">
        <div class="card" style="text-align:center">
          <div class="book-loader" aria-hidden="true">
            <div class="book-loader-cover"></div>
            <div class="book-loader-spine"></div>
            <div class="book-loader-pages">
              <div class="book-page-static">
                <div class="line-mock"></div>
                <div class="line-mock short"></div>
                <div class="line-mock"></div>
                <div class="line-mock short"></div>
              </div>
              <div class="book-page-static right">
                <div class="line-mock short"></div>
                <div class="line-mock"></div>
                <div class="line-mock"></div>
                <div class="line-mock short"></div>
              </div>
            </div>
            <div class="book-leaf">
              <div class="line-mock"></div>
              <div class="line-mock short"></div>
              <div class="line-mock"></div>
            </div>
            <div class="book-leaf d2">
              <div class="line-mock short"></div>
              <div class="line-mock"></div>
              <div class="line-mock"></div>
            </div>
            <div class="book-leaf d3">
              <div class="line-mock"></div>
              <div class="line-mock"></div>
              <div class="line-mock short"></div>
            </div>
          </div>
          <h3 id="loadingTitle" style="margin:0 0 10px">Đang lấy link truyện...</h3>
          <ul class="step-list" style="text-align:left">
            <li class="step-item"><span>Bìa sách</span><span id="stepCover" class="step-state active">Đang kết nối</span></li>
            <li class="step-item"><span>Tên truyện và tác giả</span><span id="stepMeta" class="step-state">Chờ</span></li>
            <li class="step-item"><span>Mục lục chương</span><span id="stepToc" class="step-state">Chờ</span></li>
            <li class="step-item"><span>Dung lượng EPUB</span><span id="stepSize" class="step-state">Chờ</span></li>
          </ul>
          <button id="cancelFetchBtn" type="button" class="btn btn-danger-outline">Hủy lấy link</button>
        </div>
      </section>

      <!-- 3. ERROR / 403 / 404 -->
      <section id="viewError" class="hidden">
        <div class="card">
          <div class="receipt-head">
            <span>PHIẾU TRẢ LẠI</span>
            <span id="errCode" class="receipt-no">Mã 404</span>
          </div>
          <div class="stamp">KHÔNG LẤY ĐƯỢC</div>
          <h3 id="errHeading" style="margin:0 0 8px">Không tìm thấy truyện ở link này</h3>
          <p id="errDesc" style="margin:0 0 12px;font-size:0.9rem;color:var(--muted)">
            Truyện có thể đã bị gỡ, đổi địa chỉ, hoặc link bị thiếu ký tự. Kiểm tra lại link rồi thử lần nữa.
          </p>
          <div style="background:#f7f6f2;padding:10px 12px;border-radius:8px;font-size:0.82rem;word-break:break-all;margin-bottom:14px" id="errUrl"></div>
          <button id="retryFetchBtn" type="button" class="btn btn-primary">Thử lấy lại</button>
          <button id="editUrlBtn" type="button" class="btn btn-outline-full">Sửa link</button>
        </div>
      </section>

      <!-- 4. WORKSPACE -->
      <section id="viewWorkspace" class="hidden">
        <div id="pwBox" class="pw-box hidden">
          <strong id="pwTitle">Trang đang khóa mật khẩu</strong>
          <p id="pwDesc" style="margin:6px 0 8px"></p>
          <form id="pwForm" style="display:flex;gap:8px">
            <input id="pwInput" type="password" placeholder="Nhập mật khẩu..." required />
            <button type="submit" class="btn-secondary" style="background:var(--green);color:#fff;border:none">Mở khóa</button>
          </form>
        </div>

        <div class="card">
          <div id="statusBanner" class="status-banner">Đã lấy đủ thông tin truyện.</div>
          <div class="book-summary">
            <div class="cover-box">
              <div id="headerCover" class="cover-thumb">Chưa có bìa</div>
              <button id="quickSwapCoverBtn" type="button" class="cover-swap-btn">Đổi bìa</button>
            </div>
            <div class="book-meta">
              <h3 id="metaTitle">Tên truyện</h3>
              <div id="metaAuthor" class="book-author">Tác giả</div>
              <div class="kv-row"><span>Số chương</span><span id="metaChapters">0</span></div>
              <div class="kv-row"><span>EPUB khoảng</span><span id="metaSize">0 KB</span></div>
            </div>
          </div>
        </div>

        <div class="tabs" role="tablist">
          <button class="tab-btn active" data-tab="toc" type="button">Mục lục</button>
          <button class="tab-btn" data-tab="cover" type="button">Bìa</button>
          <button class="tab-btn" data-tab="synopsis" type="button">Văn án</button>
          <button class="tab-btn" data-tab="logs" type="button">Nhật ký</button>
        </div>

        <!-- Tab Mục lục -->
        <div id="tabToc" class="card">
          <div class="search-box">
            <input id="chSearch" type="text" placeholder="Tìm chương theo tên hoặc số" />
          </div>
          <div class="range-row">
            <span>Từ</span>
            <input id="rangeStart" type="number" min="1" value="1" />
            <span>đến</span>
            <input id="rangeEnd" type="number" min="1" value="1" />
            <button id="applyRangeBtn" type="button" class="btn-secondary" style="padding:8px 10px;font-size:0.8rem">Chỉ chọn khoảng này</button>
          </div>
          <div class="bulk-row">
            <button id="selectAllBtn" type="button">Chọn tất cả</button>
            <button id="clearAllBtn" type="button">Bỏ chọn tất cả</button>
          </div>
          <div id="chapterList" class="ch-list"></div>
        </div>

        <!-- Tab Bìa (chỉ giữ tên truyện, tác giả, mẫu có sẵn & ảnh của bạn) -->
        <div id="tabCover" class="card hidden">
          <div class="cover-preview-wrap">
            <div class="cover-canvas-frame">
              <canvas id="coverCanvas" width="512" height="800"></canvas>
            </div>
          </div>
          <div id="templateStrip" class="tpl-strip"></div>
          <input id="uploadCoverInput" type="file" accept="image/*" class="hidden" />

          <label class="field-label" for="coverTitleInput">Tên truyện trên bìa</label>
          <input id="coverTitleInput" type="text" style="margin-bottom:10px" />

          <label class="field-label" for="coverAuthorInput">Tác giả trên bìa</label>
          <input id="coverAuthorInput" type="text" />
        </div>

        <!-- Tab Văn án -->
        <div id="tabSynopsis" class="card hidden">
          <div id="synopsisContent" style="white-space:pre-line;font-size:0.92rem;line-height:1.65"></div>
        </div>

        <!-- Tab Nhật ký -->
        <div id="tabLogs" class="card hidden">
          <div id="logFeed" class="log-box"></div>
        </div>
      </section>
    </main>

    <!-- Sticky bottom bar -->
    <div id="stickyBar" class="sticky-bar hidden">
      <div class="sticky-count">
        <strong id="stickyCount">0/0</strong>
        <span>chương đã chọn</span>
      </div>
      <button id="openConfirmBtn" type="button" class="btn btn-primary" style="flex:1">Tải truyện</button>
    </div>

    <!-- Modal / Sheet -->
    <div id="sheetBackdrop" class="sheet-backdrop hidden">
      <div class="sheet">
        <!-- Confirm -->
        <div id="sheetConfirm">
          <div class="receipt-head">
            <span>KIỂM TRA TRƯỚC KHI TẢI</span>
            <span class="receipt-no">SỐ 0127</span>
          </div>
          <label class="field-label" for="fileBaseInput">Tên file</label>
          <div style="display:flex;align-items:center;gap:6px;margin-bottom:10px">
            <input id="fileBaseInput" type="text" />
            <span style="color:var(--muted);font-weight:700">.epub</span>
          </div>
          <label style="display:flex;align-items:center;gap:8px;font-size:0.86rem;margin-bottom:14px;cursor:pointer">
            <input id="noDiacriticsChk" type="checkbox" />
            <span>Bỏ dấu tiếng Việt (hợp với máy đọc sách cũ)</span>
          </label>
          <div class="book-summary" style="margin-bottom:14px">
            <div id="confirmCover" class="cover-thumb" style="width:64px"></div>
            <div class="book-meta">
              <div class="kv-row"><span>Số chương</span><span id="confirmChapters">0</span></div>
              <div class="kv-row"><span>Phạm vi</span><span id="confirmRange">1 đến 1</span></div>
              <div class="kv-row"><span>Dung lượng</span><span id="confirmSize">0 KB</span></div>
              <div class="kv-row"><span>File</span><span id="confirmFile" style="max-width:190px;text-align:right;word-break:break-all"></span></div>
            </div>
          </div>
          <button id="startDownloadBtn" type="button" class="btn btn-primary">Tải truyện</button>
          <button id="closeSheetBtn" type="button" class="btn btn-outline-full">Quay lại chỉnh tiếp</button>
        </div>

        <!-- Downloading -->
        <div id="sheetProgress" class="hidden">
          <div class="receipt-head">
            <span>ĐANG TẢI TRUYỆN</span>
            <span class="receipt-no">SỐ 0127</span>
          </div>
          <div style="display:flex;justify-content:space-between;font-size:0.88rem;font-weight:700">
            <span id="progChapterText">Chương 0/0</span>
            <span id="progPctText">0%</span>
          </div>
          <div class="progress-bar"><div id="progFill" class="progress-fill"></div></div>
          <p id="progSizeNote" style="font-size:0.82rem;color:var(--muted);margin:0 0 14px"></p>
          <button id="cancelDownloadBtn" type="button" class="btn btn-danger-outline">Hủy tải</button>
          <button id="resumeDownloadBtn" type="button" class="btn btn-primary hidden" style="margin-top:8px">Tải lại</button>
        </div>

        <!-- Done -->
        <div id="sheetDone" class="hidden">
          <div class="receipt-head">
            <span>PHIẾU GIAO SÁCH</span>
            <span class="delivered-stamp">ĐÃ TẢI</span>
          </div>
          <div class="book-summary" style="margin-bottom:14px">
            <div id="doneCover" class="cover-thumb" style="width:64px"></div>
            <div class="book-meta">
              <div class="kv-row"><span>Số chương</span><span id="doneChapters">0</span></div>
              <div class="kv-row"><span>Dung lượng</span><span id="doneSize">0 KB</span></div>
              <div class="kv-row"><span>File</span><span id="doneFile" style="max-width:190px;text-align:right;word-break:break-all"></span></div>
            </div>
          </div>
          <button id="saveAgainBtn" type="button" class="btn btn-primary">Lưu file về máy</button>
          <button id="doneCloseBtn" type="button" class="btn btn-outline-full">Xong</button>
        </div>
      </div>
    </div>
  </div>

  <script>
    const TEMPLATES = [
      {
        id: 'vintage-butterfly',
        label: 'Bướm cổ điển',
        src: '/covers/vintage-butterfly.png',
        title: { topRatio: 0.37, bottomRatio: 0.56, centerXRatio: 0.50, maxWidthRatio: 0.72, fontFamily: '"Playfair Display", "Cormorant Garamond", Georgia, serif', color: '#3a322d', uppercase: true, maxLines: 2, baseSize: 44, minSize: 22 },
        author: { yRatio: 0.79, centerXRatio: 0.50, maxWidthRatio: 0.66, fontFamily: '"Cormorant Garamond", "Playfair Display", Georgia, serif', color: '#4a4039', uppercase: true, size: 22 },
      },
      {
        id: 'frame-books',
        label: 'Khung sách',
        src: '/covers/frame-books.png',
        title: { topRatio: 0.14, bottomRatio: 0.30, centerXRatio: 0.50, maxWidthRatio: 0.68, fontFamily: '"Mali", "Nunito", system-ui, sans-serif', color: '#e87a46', uppercase: false, maxLines: 2, baseSize: 42, minSize: 22 },
        author: { yRatio: 0.80, centerXRatio: 0.50, maxWidthRatio: 0.62, fontFamily: '"Nunito", "Quicksand", system-ui, sans-serif', color: '#e6b830', uppercase: false, size: 22 },
      },
      {
        id: 'mirror-rabbits',
        label: 'Thỏ gương',
        src: '/covers/mirror-rabbits.png',
        title: { topRatio: 0.65, bottomRatio: 0.78, centerXRatio: 0.50, maxWidthRatio: 0.64, fontFamily: '"Caveat", "Dancing Script", cursive', color: '#5a6b54', uppercase: false, maxLines: 2, baseSize: 46, minSize: 24 },
        author: { yRatio: 0.825, centerXRatio: 0.50, maxWidthRatio: 0.58, fontFamily: '"Caveat", "Dancing Script", cursive', color: '#73826d', uppercase: false, size: 24 },
      },
      {
        id: 'vintage-lights',
        label: 'Đèn vintage',
        src: '/covers/vintage-lights.png',
        title: { topRatio: 0.34, bottomRatio: 0.56, centerXRatio: 0.50, maxWidthRatio: 0.68, fontFamily: '"Cormorant Garamond", "Playfair Display", Georgia, serif', color: '#3f3428', uppercase: false, maxLines: 3, baseSize: 44, minSize: 24 },
        author: { yRatio: 0.67, centerXRatio: 0.50, maxWidthRatio: 0.62, fontFamily: '"Lora", Georgia, serif', italic: true, color: '#4e4132', uppercase: false, size: 22 },
      },
      {
        id: 'vintage-mirror',
        label: 'Gương cổ',
        src: '/covers/vintage-mirror.png',
        title: { topRatio: 0.34, bottomRatio: 0.62, centerXRatio: 0.66, maxWidthRatio: 0.54, fontFamily: '"Caveat", "Dancing Script", cursive', color: '#1b1815', uppercase: false, maxLines: 3, baseSize: 54, minSize: 28 },
        author: { yRatio: 0.88, centerXRatio: 0.65, maxWidthRatio: 0.50, fontFamily: '"Cormorant Garamond", Georgia, serif', color: '#2b241d', uppercase: false, size: 22 },
      },
      {
        id: 'dark-rose',
        label: 'Hồng tối',
        src: '/covers/dark-rose.png',
        title: { topRatio: 0.16, bottomRatio: 0.30, centerXRatio: 0.50, maxWidthRatio: 0.80, fontFamily: '"Playfair Display", "Noto Serif", Georgia, serif', color: '#f2f2f2', uppercase: false, maxLines: 2, baseSize: 48, minSize: 26, shadow: '0 2px 10px rgba(0,0,0,0.55)' },
        author: { yRatio: 0.89, centerXRatio: 0.50, maxWidthRatio: 0.72, fontFamily: '"Be Vietnam Pro", "Montserrat", sans-serif', color: '#e5e5e5', uppercase: true, size: 20 },
      },
      {
        id: 'blue-rabbits',
        label: 'Thỏ xanh',
        src: '/covers/blue-rabbits.png',
        title: { topRatio: 0.22, bottomRatio: 0.48, centerXRatio: 0.50, maxWidthRatio: 0.82, fontFamily: '"Mali", "Nunito", system-ui, sans-serif', color: '#1f6f78', strokeColor: '#ffffff', strokeWidth: 4, uppercase: false, maxLines: 3, baseSize: 46, minSize: 26 },
        author: { yRatio: 0.755, centerXRatio: 0.51, maxWidthRatio: 0.66, fontFamily: '"Quicksand", "Nunito", system-ui, sans-serif', color: '#ffffff', uppercase: false, size: 22 },
      },
      {
        id: 'blue-bow',
        label: 'Nơ xanh',
        src: '/covers/blue-bow.png',
        title: { topRatio: 0.31, bottomRatio: 0.56, centerXRatio: 0.50, maxWidthRatio: 0.68, fontFamily: '"Nunito", "Quicksand", system-ui, sans-serif', color: '#ffffff', strokeColor: '#4f7396', strokeWidth: 3, uppercase: false, maxLines: 3, baseSize: 44, minSize: 24 },
        author: { yRatio: 0.68, centerXRatio: 0.50, maxWidthRatio: 0.58, fontFamily: '"Quicksand", "Nunito", system-ui, sans-serif', color: '#2d4a66', uppercase: false, size: 22 },
      },
      {
        id: 'dark-floral',
        label: 'Hoa tối',
        src: '/covers/cover-dark-floral.png',
        title: { topRatio: 0.17, bottomRatio: 0.34, centerXRatio: 0.50, maxWidthRatio: 0.72, fontFamily: '"Cinzel", "Cormorant Garamond", Georgia, serif', color: '#f0ece1', uppercase: true, maxLines: 2, baseSize: 42, minSize: 22 },
        author: { yRatio: 0.80, centerXRatio: 0.50, maxWidthRatio: 0.66, fontFamily: '"Be Vietnam Pro", "Montserrat", sans-serif', color: '#e6e0d2', uppercase: true, size: 20 },
      },
      {
        id: 'burgundy-lace',
        label: 'Ren đỏ rượu',
        src: '/covers/burgundy-lace.png',
        title: { topRatio: 0.38, bottomRatio: 0.58, centerXRatio: 0.42, maxWidthRatio: 0.54, fontFamily: '"Playfair Display", Georgia, serif', italic: true, color: '#fbf3e4', uppercase: false, maxLines: 3, baseSize: 38, minSize: 20, shadow: '0 2px 8px rgba(0,0,0,0.35)' },
        author: { yRatio: 0.70, centerXRatio: 0.42, maxWidthRatio: 0.56, fontFamily: '"Lora", Georgia, serif', italic: true, color: '#f2e4cd', uppercase: false, size: 22 },
      },
      {
        id: 'stamp-cream',
        label: 'Tem kem',
        src: '/covers/stamp-cream.png',
        title: { topRatio: 0.08, bottomRatio: 0.24, centerXRatio: 0.50, maxWidthRatio: 0.80, fontFamily: '"Nunito", "Be Vietnam Pro", system-ui, sans-serif', color: '#524628', uppercase: false, maxLines: 2, baseSize: 44, minSize: 24 },
        author: { yRatio: 0.84, centerXRatio: 0.50, maxWidthRatio: 0.72, fontFamily: '"Nunito", "Be Vietnam Pro", system-ui, sans-serif', color: '#524628', uppercase: false, size: 23 },
      },
      {
        id: 'vinyl-collage',
        label: 'Đĩa than',
        src: '/covers/vinyl-collage.png',
        title: { topRatio: 0.07, bottomRatio: 0.23, centerXRatio: 0.50, maxWidthRatio: 0.84, fontFamily: '"Oswald", "Montserrat", sans-serif', color: '#b4a56d', uppercase: true, maxLines: 2, baseSize: 48, minSize: 24 },
        author: { yRatio: 0.91, centerXRatio: 0.50, maxWidthRatio: 0.78, fontFamily: '"Oswald", "Montserrat", sans-serif', color: '#b4a56d', uppercase: true, size: 24 },
      },
      {
        id: 'cherub-frame',
        label: 'Khung thiên thần',
        src: '/covers/cherub-frame.png',
        title: { topRatio: 0.36, bottomRatio: 0.58, centerXRatio: 0.50, maxWidthRatio: 0.62, fontFamily: '"Cormorant Garamond", Georgia, serif', color: '#5a503f', uppercase: false, maxLines: 3, baseSize: 42, minSize: 22 },
        author: { yRatio: 0.87, centerXRatio: 0.50, maxWidthRatio: 0.60, fontFamily: '"Cormorant Garamond", Georgia, serif', italic: true, color: '#6b604d', uppercase: false, size: 24 },
      },
      {
        id: 'starry-pine',
        label: 'Thông sao',
        src: '/covers/starry-pine.png',
        title: { topRatio: 0.14, bottomRatio: 0.32, centerXRatio: 0.50, maxWidthRatio: 0.86, fontFamily: '"Oswald", "Montserrat", sans-serif', color: '#b8c0c4', uppercase: true, maxLines: 2, baseSize: 48, minSize: 26, shadow: '0 2px 10px rgba(0,0,0,0.45)' },
        author: { yRatio: 0.08, centerXRatio: 0.50, maxWidthRatio: 0.72, fontFamily: '"Be Vietnam Pro", system-ui, sans-serif', color: '#d4dce0', uppercase: false, size: 20 },
      },
      {
        id: 'rose-gold-frame',
        label: 'Vàng hồng',
        src: '/covers/rose-gold-frame.png',
        title: { topRatio: 0.76, bottomRatio: 0.94, centerXRatio: 0.50, maxWidthRatio: 0.84, fontFamily: '"Cormorant Garamond", Georgia, serif', italic: true, color: '#fff8f6', uppercase: true, maxLines: 2, baseSize: 40, minSize: 20, shadow: '0 2px 8px rgba(70,30,38,0.35)' },
        author: { yRatio: 0.09, centerXRatio: 0.38, maxWidthRatio: 0.60, fontFamily: '"Be Vietnam Pro", system-ui, sans-serif', color: '#fff8f6', uppercase: false, size: 22 },
      },
      {
        id: 'emerald-wreath',
        label: 'Vòng ngọc',
        src: '/covers/emerald-wreath.png',
        title: { topRatio: 0.38, bottomRatio: 0.60, centerXRatio: 0.50, maxWidthRatio: 0.64, fontFamily: '"Dancing Script", "Cormorant Garamond", cursive', italic: true, color: '#e6c567', uppercase: false, maxLines: 3, baseSize: 44, minSize: 24, shadow: '0 2px 10px rgba(0,0,0,0.55)' },
        author: { yRatio: 0.82, centerXRatio: 0.50, maxWidthRatio: 0.56, fontFamily: '"Dancing Script", "Lora", cursive', italic: true, color: '#e6c567', uppercase: false, size: 26 },
      },
    ];

    const state = {
      view: 'home',
      url: '',
      jobId: null,
      preview: null,
      chapters: [],
      selected: new Set(),
      coverMode: 'real',
      templateIdx: 0,
      uploadedDataUrl: '',
      pollTimer: null,
      fetchController: null,
      lastBlob: null,
      lastFileName: '',
    };

    const $ = (id) => document.getElementById(id);

    function showView(name) {
      state.view = name;
      ['viewHome', 'viewLoading', 'viewError', 'viewWorkspace'].forEach((id) => {
        $(id).classList.toggle('hidden', id !== 'view' + name[0].toUpperCase() + name.slice(1));
      });
      $('backBtn').classList.toggle('hidden', name === 'home');
      $('stickyBar').classList.toggle('hidden', name !== 'workspace');
    }

    function formatBytes(bytes) {
      const n = Number(bytes || 0);
      if (!n) return '0 KB';
      if (n < 1024 * 1024) return Math.round(n / 1024) + ' KB';
      return (n / (1024 * 1024)).toFixed(1).replace('.', ',') + ' MB';
    }

    function stripDiacritics(str) {
      return String(str || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/đ/g, 'd')
        .replace(/Đ/g, 'D');
    }

    function sanitizeFileBase(raw) {
      let s = String(raw || 'truyen').replace(/\.epub$/i, '').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim();
      if ($('noDiacriticsChk').checked) s = stripDiacritics(s);
      return s || 'truyen';
    }

    function setStep(id, text, cls) {
      const el = $(id);
      el.textContent = text;
      el.className = 'step-state ' + (cls || '');
    }

    function wrapCanvasLines(ctx, text, maxWidth) {
      const words = String(text || '').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
      if (!words.length) return [''];
      const lines = [];
      let cur = '';
      for (const w of words) {
        const next = cur ? cur + ' ' + w : w;
        if (ctx.measureText(next).width > maxWidth && cur) {
          lines.push(cur);
          cur = w;
        } else {
          cur = next;
        }
      }
      if (cur) lines.push(cur);
      return lines;
    }

    async function ensureFontsLoadedForTemplate(tpl, title, author) {
      if (!document.fonts || typeof document.fonts.load !== 'function') return;
      const sample = (String(title || '') + ' ' + String(author || '') + ' ăâêôơưĂÂÊÔƠƯáàảãạ').slice(0, 60);
      const tasks = [
        document.fonts.load('700 40px ' + tpl.title.fontFamily, sample),
        document.fonts.load('600 22px ' + tpl.author.fontFamily, sample),
      ];
      if (tpl.title.italic) tasks.push(document.fonts.load('italic 700 40px ' + tpl.title.fontFamily, sample));
      if (tpl.author.italic) tasks.push(document.fonts.load('italic 600 22px ' + tpl.author.fontFamily, sample));
      await Promise.allSettled(tasks);
      if (document.fonts.ready) await document.fonts.ready;
    }

    function syncCoverThumbs(dataUrl) {
      ['headerCover', 'confirmCover', 'doneCover'].forEach((id) => {
        const box = $(id);
        box.innerHTML = `<img src="${dataUrl}" alt="Bìa" />`;
      });
    }

    async function renderCoverPreview() {
      const canvas = $('coverCanvas');
      const ctx = canvas.getContext('2d');
      const rawTitle = ($('coverTitleInput').value || state.preview?.bookTitle || 'Tên truyện').normalize('NFC').trim();
      const rawAuthor = ($('coverAuthorInput').value || state.preview?.author || '').normalize('NFC').trim();
      const author = rawAuthor === 'Không rõ' ? '' : rawAuthor;

      const drawWithTemplate = async (tpl) => {
        await ensureFontsLoadedForTemplate(tpl, rawTitle, author);
        const tCfg = tpl.title;
        const titleText = tCfg.uppercase ? rawTitle.toLocaleUpperCase('vi-VN') : rawTitle;
        const boxTop = canvas.height * tCfg.topRatio;
        const boxBottom = canvas.height * tCfg.bottomRatio;
        const boxHeight = boxBottom - boxTop;
        const maxWidth = canvas.width * tCfg.maxWidthRatio;
        const titleStylePrefix = (tCfg.italic ? 'italic ' : '') + '700 ';
        const hardMinSize = Math.max(16, (tCfg.minSize || 22) - 8);
        const allowedMaxLines = Math.max(tCfg.maxLines || 2, 4);
        const lineHeightRatio = 1.2;

        let fontSize = tCfg.baseSize;
        let lines = [];
        let fitted = false;

        for (let size = tCfg.baseSize; size >= tCfg.minSize; size -= 2) {
          ctx.font = titleStylePrefix + size + 'px ' + tCfg.fontFamily;
          const candidate = wrapCanvasLines(ctx, titleText, maxWidth);
          if (candidate.length <= tCfg.maxLines && candidate.length * Math.round(size * lineHeightRatio) <= boxHeight) {
            fontSize = size;
            lines = candidate;
            fitted = true;
            break;
          }
        }
        if (!fitted) {
          for (let size = tCfg.minSize - 2; size >= hardMinSize; size -= 1) {
            ctx.font = titleStylePrefix + size + 'px ' + tCfg.fontFamily;
            const candidate = wrapCanvasLines(ctx, titleText, maxWidth);
            if (candidate.length <= allowedMaxLines && candidate.length * Math.round(size * lineHeightRatio) <= boxHeight * 1.15) {
              fontSize = size;
              lines = candidate;
              fitted = true;
              break;
            }
          }
        }
        if (!fitted) {
          fontSize = hardMinSize;
          ctx.font = titleStylePrefix + fontSize + 'px ' + tCfg.fontFamily;
          lines = wrapCanvasLines(ctx, titleText, maxWidth).slice(0, allowedMaxLines);
        }

        ctx.save();
        ctx.font = titleStylePrefix + fontSize + 'px ' + tCfg.fontFamily;
        ctx.fillStyle = tCfg.color;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        if (tCfg.shadow && tCfg.shadow !== 'none') {
          ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
          ctx.shadowBlur = 8;
          ctx.shadowOffsetY = 2;
        }
        const lineHeight = Math.round(fontSize * lineHeightRatio);
        const centerX = canvas.width * (tCfg.centerXRatio ?? 0.5);
        const centerY = boxTop + boxHeight / 2;
        const startY = centerY - ((lines.length - 1) * lineHeight) / 2;
        lines.forEach((line, idx) => {
          const y = startY + idx * lineHeight;
          if (tCfg.strokeColor && tCfg.strokeWidth) {
            ctx.lineJoin = 'round';
            ctx.strokeStyle = tCfg.strokeColor;
            ctx.lineWidth = tCfg.strokeWidth;
            ctx.strokeText(line, centerX, y);
          }
          ctx.fillText(line, centerX, y);
        });
        ctx.restore();

        if (author) {
          const aCfg = tpl.author;
          const authorText = aCfg.uppercase ? author.toLocaleUpperCase('vi-VN') : author;
          const aMaxW = canvas.width * aCfg.maxWidthRatio;
          const authorStylePrefix = (aCfg.italic ? 'italic ' : '') + '600 ';
          let aSize = aCfg.size;
          ctx.font = authorStylePrefix + aSize + 'px ' + aCfg.fontFamily;
          while (aSize > 16 && ctx.measureText(authorText).width > aMaxW) {
            aSize -= 1;
            ctx.font = authorStylePrefix + aSize + 'px ' + aCfg.fontFamily;
          }
          ctx.save();
          ctx.font = authorStylePrefix + aSize + 'px ' + aCfg.fontFamily;
          ctx.fillStyle = aCfg.color;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          const ax = canvas.width * (aCfg.centerXRatio ?? 0.5);
          const ay = canvas.height * aCfg.yRatio;
          if (aCfg.strokeColor && aCfg.strokeWidth) {
            ctx.lineJoin = 'round';
            ctx.strokeStyle = aCfg.strokeColor;
            ctx.lineWidth = aCfg.strokeWidth;
            ctx.strokeText(authorText, ax, ay);
          }
          ctx.fillText(authorText, ax, ay);
          ctx.restore();
        }
      };

      ctx.clearRect(0, 0, canvas.width, canvas.height);

      if (state.coverMode === 'upload' && state.uploadedDataUrl) {
        const img = new Image();
        img.onload = () => {
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          syncCoverThumbs(canvas.toDataURL('image/png'));
        };
        img.src = state.uploadedDataUrl;
      } else if (state.coverMode === 'real' && state.preview?.hasRealCover && state.preview?.coverUrl) {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => {
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          syncCoverThumbs(canvas.toDataURL('image/png'));
        };
        img.onerror = async () => {
          const tpl = TEMPLATES[state.templateIdx] || TEMPLATES[0];
          ctx.fillStyle = '#1d4d3b';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          await drawWithTemplate(tpl);
          syncCoverThumbs(canvas.toDataURL('image/png'));
        };
        img.src = state.preview.coverUrl;
      } else {
        const tpl = TEMPLATES[state.templateIdx] || TEMPLATES[0];
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = async () => {
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          await drawWithTemplate(tpl);
          syncCoverThumbs(canvas.toDataURL('image/png'));
        };
        img.onerror = async () => {
          ctx.fillStyle = tpl.id === 'dark-floral' ? '#171717' : '#e6efe9';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          await drawWithTemplate(tpl);
          syncCoverThumbs(canvas.toDataURL('image/png'));
        };
        img.src = tpl.src;
      }
    }

    function renderTemplateStrip() {
      const strip = $('templateStrip');
      strip.innerHTML = '';
      TEMPLATES.forEach((tpl, idx) => {
        const tile = document.createElement('button');
        tile.type = 'button';
        tile.className = 'tpl-tile' + (state.coverMode === 'template' && state.templateIdx === idx ? ' active' : '');
        tile.title = tpl.label;
        tile.innerHTML = `<img src="${tpl.src}" alt="${tpl.label}" onerror="this.parentElement.textContent='${tpl.label}'" />`;
        tile.onclick = () => {
          state.coverMode = 'template';
          state.templateIdx = idx;
          renderTemplateStrip();
          renderCoverPreview();
        };
        strip.appendChild(tile);
      });
      const up = document.createElement('button');
      up.type = 'button';
      up.className = 'tpl-tile upload-tile' + (state.coverMode === 'upload' ? ' active' : '');
      up.textContent = '+ Ảnh của bạn';
      up.onclick = () => $('uploadCoverInput').click();
      strip.appendChild(up);
    }

    function renderChapters() {
      const q = $('chSearch').value.trim().toLowerCase();
      const list = $('chapterList');
      list.innerHTML = '';
      state.chapters.forEach((ch, i) => {
        const num = i + 1;
        if (q && !ch.title.toLowerCase().includes(q) && !String(num).includes(q)) return;
        const row = document.createElement('label');
        row.className = 'ch-row';
        row.innerHTML = `<input type="checkbox" ${state.selected.has(i) ? 'checked' : ''} /><span class="ch-num">${num}</span><span>${ch.title}</span>`;
        row.querySelector('input').onchange = (e) => {
          if (e.target.checked) state.selected.add(i);
          else state.selected.delete(i);
          updateCounts();
        };
        list.appendChild(row);
      });
      updateCounts();
    }

    function updateCounts() {
      const total = state.chapters.length;
      const sel = state.selected.size;
      $('stickyCount').textContent = `${sel}/${total}`;
      $('metaChapters').textContent = String(total);
      const est = Math.round(sel * 14 * 1024);
      $('metaSize').textContent = formatBytes(est);
      $('openConfirmBtn').disabled = sel === 0;
    }

    async function fetchPreview(url) {
      state.url = url;
      showView('loading');
      setStep('stepCover', 'Đang kết nối', 'active');
      setStep('stepMeta', 'Chờ', '');
      setStep('stepToc', 'Chờ', '');
      setStep('stepSize', 'Chờ', '');

      state.fetchController = new AbortController();
      try {
        const res = await fetch('/api/preview', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url }),
          signal: state.fetchController.signal,
        });
        setStep('stepCover', '✓ xong', 'done');
        setStep('stepMeta', '✓ xong', 'done');
        const data = await res.json();
        if (!res.ok) {
          showError(res.status, data.error || 'Không thể lấy thông tin truyện.', url);
          return;
        }
        setStep('stepToc', `✓ ${data.totalChapters || 0} chương`, 'done');
        setStep('stepSize', '✓ xong', 'done');

        state.preview = data;
        state.chapters = Array.isArray(data.chapters) ? data.chapters : [];
        state.selected = new Set(state.chapters.map((_, i) => i));
        state.coverMode = data.hasRealCover ? 'real' : 'template';

        $('metaTitle').textContent = data.bookTitle || 'Không rõ tên';
        $('metaAuthor').textContent = data.author || 'Không rõ tác giả';
        $('coverTitleInput').value = data.bookTitle || '';
        $('coverAuthorInput').value = data.author || '';
        $('synopsisContent').textContent = data.synopsisText || 'Không có văn án.';
        $('logFeed').innerHTML = (data.logs || []).map((l) => `<div>${l}</div>`).join('') || '<div>Chưa có nhật ký.</div>';
        $('rangeStart').value = 1;
        $('rangeEnd').value = Math.max(1, state.chapters.length);
        $('statusBanner').textContent = data.hasRealCover
          ? 'Đã lấy đủ thông tin truyện.'
          : 'Đã lấy được truyện, nhưng truyện này chưa có bìa.';

        renderTemplateStrip();
        renderChapters();
        renderCoverPreview();
        showView('workspace');
      } catch (err) {
        if (err.name === 'AbortError') {
          showView('home');
          return;
        }
        const is403 = /403|forbidden/i.test(err.message);
        showError(is403 ? 403 : 404, err.message, url);
      }
    }

    function showError(code, msg, url) {
      showView('error');
      $('errCode').textContent = `Mã ${code || 404}`;
      $('errHeading').textContent =
        code === 403 ? 'Trang từ chối truy cập (403)' : 'Không tìm thấy truyện ở link này';
      $('errDesc').textContent = msg;
      $('errUrl').textContent = url;
    }

    async function startDownloadJob() {
      const selectedIndices = [...state.selected].sort((a, b) => a - b);
      const title = ($('coverTitleInput').value || state.preview.bookTitle || 'truyen').trim();
      const author = ($('coverAuthorInput').value || state.preview.author || 'Không rõ').trim();
      const base = sanitizeFileBase($('fileBaseInput').value || `${title} - ${author}`);
      const filename = `${base}.epub`;
      state.lastFileName = filename;

      $('sheetConfirm').classList.add('hidden');
      $('sheetProgress').classList.remove('hidden');
      $('sheetDone').classList.add('hidden');
      $('cancelDownloadBtn').classList.remove('hidden');
      $('resumeDownloadBtn').classList.add('hidden');

      const coverDataUrl =
        state.coverMode === 'real' && state.preview?.hasRealCover
          ? undefined
          : $('coverCanvas').toDataURL('image/png');

      const res = await fetch('/api/jobs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: state.url,
          selectedChapterIndices: selectedIndices,
          title,
          author,
          filename,
          coverDataUrl,
        }),
      });
      const json = await res.json();
      state.jobId = json.jobId;
      pollDownload();
    }

    async function pollDownload() {
      if (!state.jobId) return;
      try {
        const res = await fetch('/api/jobs/' + encodeURIComponent(state.jobId));
        const job = await res.json();
        const total = job.totalChapters || state.selected.size || 1;
        const done = job.completedChapters || 0;
        const pct = Math.min(100, Math.round((done / total) * 100));

        $('progChapterText').textContent = `Chương ${done}/${total}`;
        $('progPctText').textContent = `${pct}%`;
        $('progFill').style.width = `${pct}%`;
        $('progSizeNote').textContent = job.message || '';
        $('logFeed').innerHTML = (job.logs || []).map((l) => `<div>${l}</div>`).join('');

        if (job.status === 'need_password' && job.passwordPrompt) {
          $('sheetBackdrop').classList.add('hidden');
          $('pwBox').classList.remove('hidden');
          $('pwTitle').textContent = `Khóa mật khẩu: ${job.passwordPrompt.chapterTitle}`;
          $('pwDesc').textContent = job.passwordPrompt.error || 'Nhập mật khẩu để tiếp tục tải.';
          return;
        }

        if (job.status === 'canceled' || job.status === 'error') {
          $('cancelDownloadBtn').classList.add('hidden');
          $('resumeDownloadBtn').classList.remove('hidden');
          return;
        }

        if (job.status === 'done' && job.epubReady) {
          const dlRes = await fetch('/api/jobs/' + encodeURIComponent(state.jobId) + '/download', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              filename: state.lastFileName,
              title: ($('coverTitleInput').value || job.bookTitle).trim(),
              author: ($('coverAuthorInput').value || job.author).trim(),
              coverDataUrl: state.coverMode === 'real' && job.hasRealCover ? undefined : $('coverCanvas').toDataURL('image/png'),
            }),
          });
          const blob = await dlRes.blob();
          state.lastBlob = blob;
          triggerBlobDownload(blob, state.lastFileName);

          $('sheetProgress').classList.add('hidden');
          $('sheetDone').classList.remove('hidden');
          $('doneChapters').textContent = String(total);
          $('doneSize').textContent = formatBytes(blob.size);
          $('doneFile').textContent = state.lastFileName;
          return;
        }

        state.pollTimer = setTimeout(pollDownload, 1000);
      } catch {
        state.pollTimer = setTimeout(pollDownload, 1500);
      }
    }

    function triggerBlobDownload(blob, filename) {
      const u = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = u;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(u), 1500);
    }

    // Events
    $('homeForm').onsubmit = (e) => { e.preventDefault(); fetchPreview($('urlInput').value.trim()); };
    $('pasteBtn').onclick = async () => {
      try { $('urlInput').value = (await navigator.clipboard.readText()).trim(); } catch {}
    };
    document.querySelectorAll('.shelf-item').forEach((item) => {
      item.onclick = () => {
        const idx = Number(item.dataset.tpl || 0);
        state.templateIdx = idx;
        state.coverMode = 'template';
        if (!state.preview) {
          state.preview = { bookTitle: 'Tên truyện', author: '', hasRealCover: false };
          $('coverTitleInput').value = '';
          $('coverAuthorInput').value = '';
        }
        renderTemplateStrip();
        renderCoverPreview();
        $('urlInput').focus();
      };
    });
    $('backBtn').onclick = () => { clearTimeout(state.pollTimer); showView('home'); };
    $('cancelFetchBtn').onclick = () => state.fetchController?.abort();
    $('retryFetchBtn').onclick = () => fetchPreview(state.url);
    $('editUrlBtn').onclick = () => { showView('home'); $('urlInput').focus(); };

    document.querySelectorAll('.tab-btn').forEach((btn) => {
      btn.onclick = () => {
        document.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        const t = btn.dataset.tab;
        $('tabToc').classList.toggle('hidden', t !== 'toc');
        $('tabCover').classList.toggle('hidden', t !== 'cover');
        $('tabSynopsis').classList.toggle('hidden', t !== 'synopsis');
        $('tabLogs').classList.toggle('hidden', t !== 'logs');
        if (t === 'cover') renderCoverPreview();
      };
    });

    $('quickSwapCoverBtn').onclick = () => {
      state.coverMode = 'template';
      state.templateIdx = (state.templateIdx + 1) % TEMPLATES.length;
      renderTemplateStrip();
      renderCoverPreview();
      document.querySelector('.tab-btn[data-tab="cover"]').click();
    };

    $('uploadCoverInput').onchange = (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const r = new FileReader();
      r.onload = () => {
        state.uploadedDataUrl = r.result;
        state.coverMode = 'upload';
        renderTemplateStrip();
        renderCoverPreview();
      };
      r.readAsDataURL(file);
    };

    ['coverTitleInput', 'coverAuthorInput'].forEach((id) => {
      $(id).oninput = renderCoverPreview;
    });

    $('chSearch').oninput = renderChapters;
    $('selectAllBtn').onclick = () => { state.selected = new Set(state.chapters.map((_, i) => i)); renderChapters(); };
    $('clearAllBtn').onclick = () => { state.selected.clear(); renderChapters(); };
    $('applyRangeBtn').onclick = () => {
      const s = Math.max(1, Number($('rangeStart').value) || 1);
      const e = Math.min(state.chapters.length, Number($('rangeEnd').value) || state.chapters.length);
      state.selected = new Set();
      for (let i = s - 1; i < e; i++) state.selected.add(i);
      renderChapters();
    };

    $('openConfirmBtn').onclick = () => {
      const sel = [...state.selected].sort((a, b) => a - b);
      const title = ($('coverTitleInput').value || state.preview.bookTitle || 'truyen').trim();
      const author = ($('coverAuthorInput').value || state.preview.author || '').trim();
      const base = sanitizeFileBase(author ? `${title} - ${author}` : title);
      $('fileBaseInput').value = base;
      $('confirmChapters').textContent = String(sel.length);
      $('confirmRange').textContent = sel.length ? `${sel[0] + 1} đến ${sel[sel.length - 1] + 1}` : '0';
      $('confirmSize').textContent = formatBytes(sel.length * 14 * 1024);
      $('confirmFile').textContent = `${base}.epub`;
      $('sheetConfirm').classList.remove('hidden');
      $('sheetProgress').classList.add('hidden');
      $('sheetDone').classList.add('hidden');
      $('sheetBackdrop').classList.remove('hidden');
    };

    $('fileBaseInput').oninput = () => {
      $('confirmFile').textContent = `${sanitizeFileBase($('fileBaseInput').value)}.epub`;
    };
    $('noDiacriticsChk').onchange = () => {
      $('fileBaseInput').value = sanitizeFileBase($('fileBaseInput').value);
      $('confirmFile').textContent = `${$('fileBaseInput').value}.epub`;
    };

    $('closeSheetBtn').onclick = () => $('sheetBackdrop').classList.add('hidden');
    $('startDownloadBtn').onclick = startDownloadJob;
    $('cancelDownloadBtn').onclick = async () => {
      if (!state.jobId) return;
      await fetch('/api/jobs/' + encodeURIComponent(state.jobId) + '/cancel', { method: 'POST' });
    };
    $('resumeDownloadBtn').onclick = startDownloadJob;
    $('saveAgainBtn').onclick = () => state.lastBlob && triggerBlobDownload(state.lastBlob, state.lastFileName);
    $('doneCloseBtn').onclick = () => $('sheetBackdrop').classList.add('hidden');

    $('pwForm').onsubmit = async (e) => {
      e.preventDefault();
      if (!state.jobId) return;
      const res = await fetch('/api/jobs/' + encodeURIComponent(state.jobId) + '/password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: $('pwInput').value }),
      });
      const data = await res.json();
      if (data.accepted) {
        $('pwBox').classList.add('hidden');
        $('pwInput').value = '';
        $('sheetBackdrop').classList.remove('hidden');
        $('sheetConfirm').classList.add('hidden');
        $('sheetProgress').classList.remove('hidden');
        pollDownload();
      } else {
        $('pwDesc').textContent = data.message || 'Mật khẩu sai, thử lại.';
      }
    };
  </script>
</body>
</html>
