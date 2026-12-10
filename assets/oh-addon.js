/* =========================================================
 * AI 口腔健康衛教 — 使用者姓名 + 背景存檔(口腔快照 + 測驗成績)
 *
 * 儲存位置:研究者自己的 Google 雲端硬碟(Google Apps Script,免費)
 * 口腔快照 → 建立「日期_時分秒-姓名」子資料夾(AI回饋.txt + 口腔照片.jpg),並記一列到試算表
 * 衛教測驗 → 完成時把分數與每題作答記一列到試算表
 * 收集開關 → 研究者在試算表「設定」分頁勾選/取消;關閉時照常使用但不保存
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
    "html,body{overflow-x:clip}" +   // 防止手機頁面左右晃動、畫面被切掉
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
      '<h2>歡迎使用</h2><p>請先輸入您的姓名</p>' +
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
      body: JSON.stringify(Object.assign({ token: TOKEN }, rec))   // 口腔快照或測驗(rec.type === "quiz")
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
        if (ok) console.log("[oh] 已補傳 " + ok + " 筆");   // 靜默補傳,不打擾使用者
      });
    }).catch(function () {}).then(function () { flushing = false; });
  }

  function downloadLocal(rec) {      // 研究人員手動救援用(一般流程不會觸發)
    if (rec.type === "quiz") {
      var q = document.createElement("a");
      q.href = URL.createObjectURL(new Blob(["﻿" + JSON.stringify(rec, null, 2)], { type: "text/plain;charset=utf-8" }));
      q.download = rec.folder + ".txt"; q.click(); return;
    }
    var a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["﻿" + rec.text], { type: "text/plain;charset=utf-8" }));
    a.download = rec.folder + "_AI回饋.txt"; a.click();
    setTimeout(function () {
      var b = document.createElement("a");
      b.href = "data:image/jpeg;base64," + rec.image; b.download = rec.folder + "_口腔照片.jpg"; b.click();
    }, 600);
  }
  // 若某支手機一直補傳失敗,研究人員可在該手機瀏覽器網址列輸入 javascript:__ohDownloadPending() 把暫存資料下載下來
  window.__ohDownloadPending = function () {
    queueAll().then(function (l) { (l || []).forEach(function (r, i) { setTimeout(function () { downloadLocal(r); }, i * 1500); }); });
  };

  // ---------- 收集開關(研究者在試算表「設定」分頁控制)----------
  // 網頁開啟時向 Apps Script 查詢;關閉時口腔快照「完全不送出」照片。
  // 伺服器端也會再檢查一次,所以就算這裡查詢失敗,關閉時也不會被保存。
  var status = { snapshot: null, quiz: null, at: 0 };
  function refreshStatus() {
    if (!SAVE_URL) return Promise.resolve(status);
    return fetch(SAVE_URL + "?action=status", { cache: "no-store" })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        // 舊版 Apps Script 沒有 status 欄位 → 不採用(視為要收集)
        if (j && j.ok && typeof j.snapshot === "boolean") status = { snapshot: j.snapshot, quiz: !!j.quiz, at: Date.now() };
        return status;
      })
      .catch(function () { return status; });
  }
  function collecting(kind) {            // 回傳 Promise<boolean>;不確定時當作「要收集」交給伺服器判斷
    var fresh = Date.now() - status.at < 60e3;
    var p = fresh ? Promise.resolve(status) : Promise.race([refreshStatus(), new Promise(function (r) { setTimeout(function () { r(status); }, 3000); })]);
    return p.then(function (s) { return s[kind] !== false; });
  }
  window.__ohStatus = function () { return refreshStatus(); };   // 除錯用

  // ---------- 由主程式在 AI 回饋完成時呼叫 ----------
  window.__ohSave = function (dataUrl, aiText) {
    var name = getName() || "未命名";
    var stamp = stampNow();
    var rec = {
      folder: stamp + "-" + name,
      name: name,
      aiText: String(aiText || ""),
      device: navigator.userAgent,
      image: String(dataUrl || "").split(",")[1] || "",
      text:
        "姓名:" + name + "\r\n" +
        "時間:" + readable(stamp) + "(台灣時間)\r\n" +
        "裝置:" + navigator.userAgent + "\r\n" +
        "----------------------------------------\r\n" +
        "AI 回饋內容:\r\n\r\n" + String(aiText || "").replace(/\n/g, "\r\n") + "\r\n\r\n" +
        "※ 此結果為影像衛教參考,不能取代牙醫師檢查與診斷。\r\n"
    };
    // 全程不顯示任何訊息(背景靜默上傳)。
    // 主程式會等這個 Promise:上傳完成(或最多 8 秒)才把 AI 回饋顯示出來,
    // 使用者只會看到「AI 分析中」。超過 8 秒則繼續在背景傳,失敗就暫存手機、之後自動補傳。
    var done = collecting("snapshot").then(function (on) {
      if (!on) return;                                   // 收集開關關閉:什麼都不送、不存
      return sendOrQueue(rec);
    });
    var limit = new Promise(function (resolve) { setTimeout(resolve, 8000); });
    return Promise.race([done, limit]);
  };

  function sendOrQueue(rec) {
    return new Promise(function (resolve) {
      if (!SAVE_URL) { queuePut(rec).catch(function () {}).then(resolve); return; }
      upload(rec).then(function () { resolve(); flushQueue(); })
        .catch(function () { queuePut(rec).catch(function () { console.warn("[oh] 儲存失敗", rec.folder); }).then(resolve); });
    });
  }

  // ---------- 衛教測驗:記錄每題作答與成績 ----------
  var quizAns = {};                                      // 單元 id → [{q, pick, ok}]
  function unitKey(u) { return (u && u.id) || "unknown"; }
  window.__ohQuizAns = function (unit, idx, q, pick) {
    var k = unitKey(unit); (quizAns[k] = quizAns[k] || [])[idx] = { ok: pick === q.answer, pick: pick };
  };
  window.__ohQuizReset = function (unit) { delete quizAns[unitKey(unit)]; };
  window.__ohQuizDone = function (unit, correct, total) {
    var k = unitKey(unit), list = quizAns[k] || [];
    delete quizAns[k];
    var name = getName() || "未命名", stamp = stampNow();
    var detail = [];
    for (var i = 0; i < total; i++) {
      var a = list[i];
      detail.push((i + 1) + (a ? (a.ok ? "✓" : "✗" + String.fromCharCode(65 + a.pick)) : "-"));
    }
    var rec = {
      type: "quiz",
      folder: "quiz-" + stamp + "-" + name,               // 佇列用的唯一鍵
      id: "quiz-" + stamp + "-" + name,
      name: name,
      unitId: k, unitLabel: (unit && unit.label) || "", unitTitle: (unit && unit.title) || "",
      correct: correct, total: total,
      detail: detail.join(" "),
      device: navigator.userAgent
    };
    collecting("quiz").then(function (on) { if (on) sendOrQueue(rec); });   // 完全背景,不影響畫面
  };

  // ---------- 啟動 ----------
  function init() {
    if (getName()) renderUser(); else showGate();
    refreshStatus();
    flushQueue();
    window.addEventListener("online", flushQueue);
    document.addEventListener("visibilitychange", function () { if (!document.hidden) flushQueue(); });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();
