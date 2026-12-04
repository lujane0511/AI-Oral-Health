/* =========================================================
 * AI 口腔健康衛教 — 使用者姓名 + 自動儲存(照片 + AI 回饋)
 *
 * 儲存位置:研究者自己的 Google 雲端硬碟(Google Apps Script,免費)
 * 每次分析完成 → 在指定資料夾建立「日期_時分秒-姓名」子資料夾,內含:
 *    AI回饋.txt   (姓名、時間、AI 回饋全文)
 *    口腔照片.jpg (當下拍攝/上傳的照片)
 *
 * 設定:把 Apps Script 部署後的網址貼到下面 SAVE_URL,TOKEN 要和 Code.gs 相同。
 * 沒設定或上傳失敗時:資料先暫存在這台手機,恢復連線/下次開啟網頁會自動補傳。
 * ========================================================= */
(function () {
  "use strict";

  // ======== 只需要改這兩行 ========
  var SAVE_URL = "https://script.google.com/macros/s/AKfycbwQAJ0CQF88Cmb4PwrCal_nP8gVFL0a-AtAYq5w4ut7pK6NYDQyoHjl1WHROmeaiuzYqg/exec";
  var TOKEN = "oh-uDcYl3LXcsoZ5MoE";  // 必須和 Code.gs 裡的 TOKEN 一樣
  // =================================

  var NAME_KEY = "oh_user_name";
  var DB_NAME = "oh_pending", STORE = "items";

  // ---------- 小工具 ----------
  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function stampNow() {            // 台灣時間 → 20261204_153012
    var d = new Date(Date.now() + 8 * 3600e3);
    return d.getUTCFullYear() + pad(d.getUTCMonth() + 1) + pad(d.getUTCDate()) + "_" +
           pad(d.getUTCHours()) + pad(d.getUTCMinutes()) + pad(d.getUTCSeconds());
  }
  function readable(stamp) {      // 20261204_153012 → 2026/12/04 15:30:12
    return stamp.replace(/^(\d{4})(\d{2})(\d{2})_(\d{2})(\d{2})(\d{2})$/, "$1/$2/$3 $4:$5:$6");
  }
  function cleanName(s) { return String(s || "").replace(/[\\/:*?"<>|\r\n\t]/g, "").trim().slice(0, 30); }
  function getName() { try { return sessionStorage.getItem(NAME_KEY) || ""; } catch (e) { return window.__ohName || ""; } }
  function setName(n) { window.__ohName = n; try { sessionStorage.setItem(NAME_KEY, n); } catch (e) {} }

  // ---------- 樣式 ----------
  var css =
    "#oh-gate{position:fixed;inset:0;z-index:99999;background:rgba(22,16,47,.92);display:flex;align-items:center;justify-content:center;padding:20px}" +
    "#oh-gate .box{background:#fff;border-radius:20px;max-width:420px;width:100%;padding:28px 22px;box-shadow:0 20px 60px rgba(0,0,0,.35);text-align:center}" +
    "#oh-gate h2{margin:0 0 6px;font-size:24px;color:#221d3b}" +
    "#oh-gate p{margin:0 0 18px;color:#706a84;font-size:16px;line-height:1.6}" +
    "#oh-gate input{width:100%;font-size:22px;padding:14px 16px;border:2px solid #ded9ef;border-radius:14px;outline:none;text-align:center}" +
    "#oh-gate input:focus{border-color:#6250d9}" +
    "#oh-gate button{margin-top:16px;width:100%;font-size:20px;font-weight:700;padding:14px;border:0;border-radius:14px;background:#6250d9;color:#fff}" +
    "#oh-gate .err{color:#d33;font-size:15px;min-height:20px;margin-top:8px}" +
    "#oh-user{position:fixed;right:10px;bottom:10px;z-index:9990;background:#fff;border:1px solid #ded9ef;border-radius:999px;padding:6px 8px 6px 14px;font-size:14px;color:#221d3b;box-shadow:0 4px 14px rgba(0,0,0,.12);display:flex;gap:8px;align-items:center}" +
    "#oh-user button{border:0;background:#eeeafd;color:#6250d9;border-radius:999px;padding:5px 10px;font-size:13px;font-weight:700}" +
    "#oh-toast{position:fixed;left:50%;transform:translateX(-50%);bottom:60px;z-index:99998;max-width:92vw;background:#221d3b;color:#fff;padding:12px 16px;border-radius:14px;font-size:15px;line-height:1.5;box-shadow:0 8px 24px rgba(0,0,0,.25);display:none}" +
    "#oh-toast.ok{background:#1f8a5b}#oh-toast.warn{background:#b7791f}#oh-toast.err{background:#c53030}";
  var st = document.createElement("style"); st.textContent = css; document.head.appendChild(st);

  // ---------- 提示訊息 ----------
  var toastTimer = null;
  function toast(msg, kind, ms) {
    var t = document.getElementById("oh-toast");
    if (!t) { t = document.createElement("div"); t.id = "oh-toast"; t.setAttribute("role", "status"); document.body.appendChild(t); }
    t.className = kind || ""; t.textContent = msg; t.style.display = "block";
    clearTimeout(toastTimer);
    if (ms !== 0) toastTimer = setTimeout(function () { t.style.display = "none"; }, ms || 5000);
  }

  // ---------- 進入頁面先輸入姓名 ----------
  function showGate() {
    if (document.getElementById("oh-gate")) return;
    var g = document.createElement("div"); g.id = "oh-gate";
    g.innerHTML =
      '<form class="box" autocomplete="off">' +
      '<h2>歡迎使用</h2><p>請先輸入您的姓名<br>拍照分析的結果會用這個名字保存</p>' +
      '<input id="oh-name" maxlength="30" placeholder="例如:王小明" enterkeyhint="done">' +
      '<div class="err" id="oh-err"></div>' +
      '<button type="submit">開始使用</button></form>';
    document.body.appendChild(g);
    var inp = g.querySelector("#oh-name");
    setTimeout(function () { inp.focus(); }, 50);
    g.querySelector("form").addEventListener("submit", function (ev) {
      ev.preventDefault();
      var n = cleanName(inp.value);
      if (!n) { g.querySelector("#oh-err").textContent = "請輸入姓名"; inp.focus(); return; }
      setName(n); g.remove(); renderUser();
      toast("您好," + n + "!", "ok", 2500);
    });
  }
  function renderUser() {
    var u = document.getElementById("oh-user");
    if (!u) { u = document.createElement("div"); u.id = "oh-user"; document.body.appendChild(u); }
    u.innerHTML = '<span>使用者:<b></b></span><button type="button">更換</button>';
    u.querySelector("b").textContent = getName();
    u.querySelector("button").onclick = function () { setName(""); u.remove(); showGate(); };
  }

  // ---------- 暫存(IndexedDB):上傳失敗時保存,之後自動補傳 ----------
  function db() {
    return new Promise(function (res, rej) {
      if (!window.indexedDB) return rej(new Error("no idb"));
      var r = indexedDB.open(DB_NAME, 1);
      r.onupgradeneeded = function () { r.result.createObjectStore(STORE, { keyPath: "folder" }); };
      r.onsuccess = function () { res(r.result); }; r.onerror = function () { rej(r.error); };
    });
  }
  function idb(mode, fn) {
    return db().then(function (d) {
      return new Promise(function (res, rej) {
        var tx = d.transaction(STORE, mode), s = tx.objectStore(STORE), out = fn(s);
        tx.oncomplete = function () { res(out && out.result !== undefined ? out.result : out); };
        tx.onerror = function () { rej(tx.error); };
      });
    });
  }
  function queuePut(rec) { return idb("readwrite", function (s) { return s.put(rec); }); }
  function queueDel(key) { return idb("readwrite", function (s) { return s.delete(key); }); }
  function queueAll() { return idb("readonly", function (s) { return s.getAll(); }); }

  // ---------- 上傳到 Google 雲端硬碟 ----------
  function upload(rec) {
    // 用 text/plain 送出,避免 CORS 預檢(Apps Script 不支援 OPTIONS)
    return fetch(SAVE_URL, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ token: TOKEN, folder: rec.folder, name: rec.name, text: rec.text, image: rec.image })
    }).then(function (r) { return r.json(); }).then(function (j) {
      if (!j || !j.ok) throw new Error((j && j.error) || "上傳失敗");
      return j;
    });
  }

  var flushing = false;
  function flushQueue() {
    if (!SAVE_URL || flushing || !navigator.onLine) return;
    flushing = true;
    queueAll().then(function (list) {
      list = list || [];
      if (!list.length) return;
      var ok = 0;
      return list.reduce(function (p, rec) {
        return p.then(function () { return upload(rec).then(function () { ok++; return queueDel(rec.folder); }).catch(function () {}); });
      }, Promise.resolve()).then(function () {
        if (ok) toast("已補傳 " + ok + " 筆先前暫存的資料到雲端。", "ok");
      });
    }).catch(function () {}).then(function () { flushing = false; });
  }

  function downloadLocal(rec) {      // 備援:直接下載到手機
    var a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["﻿" + rec.text], { type: "text/plain;charset=utf-8" }));
    a.download = rec.folder + "_AI回饋.txt"; a.click();
    setTimeout(function () {
      var b = document.createElement("a");
      b.href = "data:image/jpeg;base64," + rec.image; b.download = rec.folder + "_口腔照片.jpg"; b.click();
    }, 600);
  }
  window.__ohDownloadPending = function () {
    queueAll().then(function (l) { (l || []).forEach(function (r, i) { setTimeout(function () { downloadLocal(r); }, i * 1500); }); });
  };

  // ---------- 由主程式在 AI 回饋完成時呼叫 ----------
  window.__ohSave = function (dataUrl, aiText) {
    var name = getName() || "未命名";
    var stamp = stampNow();
    var rec = {
      folder: stamp + "-" + name,
      name: name,
      image: String(dataUrl || "").split(",")[1] || "",
      text:
        "姓名:" + name + "\r\n" +
        "時間:" + readable(stamp) + "(台灣時間)\r\n" +
        "裝置:" + navigator.userAgent + "\r\n" +
        "----------------------------------------\r\n" +
        "AI 回饋內容:\r\n\r\n" + String(aiText || "").replace(/\n/g, "\r\n") + "\r\n\r\n" +
        "※ 此結果為影像衛教參考,不能取代牙醫師檢查與診斷。\r\n"
    };
    if (!SAVE_URL) {
      queuePut(rec).catch(function () {});
      toast("尚未設定雲端儲存網址,資料先暫存在此手機(" + rec.folder + ")。", "warn", 7000);
      return;
    }
    toast("正在儲存「" + rec.folder + "」…", "", 0);
    upload(rec).then(function () {
      toast("✅ 已儲存:" + rec.folder, "ok", 5000);
      flushQueue();
    }).catch(function () {
      queuePut(rec).then(function () {
        toast("⚠️ 網路不穩,資料已暫存在此手機,恢復連線後會自動補傳。", "warn", 8000);
      }).catch(function () {
        toast("⚠️ 儲存失敗,改為下載到手機。", "err", 6000); downloadLocal(rec);
      });
    });
  };

  // ---------- 啟動 ----------
  function init() {
    if (getName()) renderUser(); else showGate();
    flushQueue();
    window.addEventListener("online", flushQueue);
    document.addEventListener("visibilitychange", function () { if (!document.hidden) flushQueue(); });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();
