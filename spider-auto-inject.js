(function () {
  "use strict";

  console.log("[RG-AUTO] script injected on:", location.href);

  const BACKEND_ORIGIN = location.origin;
  const PROXY_PREFIX = "/rg-proxy";
  const PASSWORD_DEFAULT = "victorycloud123";
  const AUTO_SUBMIT_REGISTER = true;
  const AUTO_ENTER_SPIDER = true;

  let manualCountryMode = false;
  let lockedCountryHole = null;
  let countryClickCount = 0;
  let autoSubmittedAfterCountry = false;
  let forceProceedAfterCountry = null;

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  function toProxyUrl(urlStr) {
    if (typeof urlStr !== "string" || !urlStr) return urlStr;
    return urlStr.replace(/^https?:\/\/(www\.)?raccoongame\.com/i, `${BACKEND_ORIGIN}${PROXY_PREFIX}`);
  }

  function installProxyGuard() {
    if (!location.pathname.startsWith(PROXY_PREFIX)) return;
    if (window.__rgProxyGuardInstalled) return;
    window.__rgProxyGuardInstalled = true;

    try {
      const origAssign = window.location.assign.bind(window.location);
      const origReplace = window.location.replace.bind(window.location);
      window.location.assign = function (u) {
        return origAssign(toProxyUrl(u));
      };
      window.location.replace = function (u) {
        return origReplace(toProxyUrl(u));
      };
    } catch (_) {}

    try {
      const origOpen = window.open.bind(window);
      window.open = function (u, target, features) {
        return origOpen(toProxyUrl(u), "_self", features);
      };
    } catch (_) {}

    document.addEventListener(
      "click",
      function (e) {
        const a = e.target && e.target.closest ? e.target.closest("a[href]") : null;
        if (!a) return;
        const href = a.getAttribute("href") || "";
        const fixed = toProxyUrl(href);
        if (fixed !== href) {
          a.setAttribute("href", fixed);
          a.setAttribute("target", "_self");
        }
      },
      true
    );
  }

  function isAlreadyRegistered() {
    try {
      return sessionStorage.getItem("rg_spider_registered") === "1";
    } catch (_) {
      return false;
    }
  }

  function markRegisteredDone() {
    try {
      sessionStorage.removeItem("rg_auto_spider_active");
      sessionStorage.setItem("rg_spider_registered", "1");
    } catch (_) {}
  }

  function clearAllAutoFlags() {
    try {
      sessionStorage.removeItem("rg_auto_spider_active");
      sessionStorage.removeItem("rg_spider_registered");
    } catch (_) {}
  }

  function shouldRunAuto() {
    let hasFlag = false;
    try {
      const fullHref = location.href;
      if (fullHref.includes("autoSpider=1")) {
        hasFlag = true;
        clearAllAutoFlags();
        sessionStorage.setItem("rg_auto_spider_active", "1");
        const cleaned = fullHref
          .replace(/([?&])autoSpider=1(&|$)/, (_, sep, end) => (end === "&" ? sep : ""))
          .replace(/[?&]#/, "#")
          .replace(/[?&]$/, "");
        history.replaceState(null, "", cleaned);
      }
    } catch (_) {}

    if (hasFlag) return true;
    if (isAlreadyRegistered()) return false;

    try {
      return sessionStorage.getItem("rg_auto_spider_active") === "1";
    } catch (_) {
      return false;
    }
  }

  function isVisibleEl(el) {
    if (!el || ["rg-boot-cover", "rg-blocker", "rg-auto-hud"].includes(el.id)) return false;
    if (el.closest && el.closest("#rg-auto-hud")) return false;
    const r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return false;
    const st = window.getComputedStyle(el);
    return st.display !== "none" && st.visibility !== "hidden" && Number(st.opacity || 1) > 0;
  }

  function injectCoverAndBlocker() {
    if (!document.body || isAlreadyRegistered()) return;

    if (!document.getElementById("rg-boot-cover")) {
      const cover = document.createElement("div");
      cover.id = "rg-boot-cover";
      cover.style.cssText = `
        position: fixed;
        inset: 0;
        background: #ffffff;
        z-index: 2147483645;
        pointer-events: none;
        clip-path: none;
      `;
      document.body.appendChild(cover);
    }

    if (!document.getElementById("rg-blocker")) {
      const blocker = document.createElement("div");
      blocker.id = "rg-blocker";
      blocker.style.cssText = `
        position: fixed;
        inset: 0;
        background: transparent;
        z-index: 2147483646;
        pointer-events: auto;
      `;
      document.body.appendChild(blocker);
    }
  }

  function setCoverHole(rect, padLeft = 4, padTop = 4, padRight = 4, padBottom = 4) {
    const cover = document.getElementById("rg-boot-cover");
    const blocker = document.getElementById("rg-blocker");
    if (!cover) return;

    cover.style.display = "block";

    if (!rect) {
      cover.style.clipPath = "none";
      if (blocker) blocker.style.pointerEvents = "auto";
      return;
    }

    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const left = Math.max(0, Math.floor(rect.left - padLeft));
    const top = Math.max(0, Math.floor(rect.top - padTop));
    const right = Math.min(vw, Math.ceil(rect.right + padRight));
    const bottom = Math.min(vh, Math.ceil(rect.bottom + padBottom));

    if (right <= left || bottom <= top) {
      cover.style.clipPath = "none";
      if (blocker) blocker.style.pointerEvents = "auto";
      return;
    }

    cover.style.clipPath = `polygon(
      0px 0px,
      ${vw}px 0px,
      ${vw}px ${vh}px,
      0px ${vh}px,
      0px 0px,
      ${left}px ${top}px,
      ${left}px ${bottom}px,
      ${right}px ${bottom}px,
      ${right}px ${top}px,
      ${left}px ${top}px
    )`;

    if (blocker) {
      blocker.style.pointerEvents = "none";
    }
  }

  function resumeBlocker() {
    setCoverHole(null);
  }

  function revealPage(keepHud = false) {
    manualCountryMode = false;
    lockedCountryHole = null;
    countryClickCount = 0;
    setCountryActionButton(false);
    const blocker = document.getElementById("rg-blocker");
    if (blocker) blocker.remove();
    const cover = document.getElementById("rg-boot-cover");
    if (cover) cover.remove();
    if (!keepHud) {
      const hud = document.getElementById("rg-auto-hud");
      if (hud) hud.remove();
    }
  }

  function injectHud() {
    if (!document.body || isAlreadyRegistered() || document.getElementById("rg-auto-hud")) return;
    const hud = document.createElement("div");
    hud.id = "rg-auto-hud";
    hud.style.cssText = `
      position: fixed;
      top: 16px;
      left: 50%;
      transform: translateX(-50%);
      z-index: 2147483647;
      background: #0b0f0b;
      color: #2ecc71;
      border: 1px solid #2ecc71;
      border-radius: 6px;
      padding: 8px 14px;
      font-family: monospace;
      font-size: 12px;
      display: flex;
      align-items: center;
      gap: 10px;
      box-shadow: 0 0 12px rgba(46, 204, 113, 0.35);
    `;
    hud.innerHTML = `
      <span id="rg-auto-hud-text">Đang chuẩn bị Spider-Man...</span>
      <button id="rg-confirm-vn-btn" type="button" style="
        display: none;
        background: #f59e0b;
        color: #111827;
        border: none;
        border-radius: 4px;
        padding: 4px 8px;
        font-family: monospace;
        font-size: 11px;
        font-weight: 700;
        cursor: pointer;
      ">Xong VN -> Register</button>
    `;
    document.body.appendChild(hud);

    const btn = hud.querySelector("#rg-confirm-vn-btn");
    if (btn) {
      btn.addEventListener("click", function () {
        if (typeof forceProceedAfterCountry === "function") {
          forceProceedAfterCountry();
        }
      });
    }
  }

  function setHud(msg, ok = true) {
    if (isAlreadyRegistered()) return;
    injectHud();
    const hud = document.getElementById("rg-auto-hud");
    const txt = document.getElementById("rg-auto-hud-text");
    if (!hud || !txt) return;
    txt.textContent = msg;
    hud.style.color = ok ? "#2ecc71" : "#e74c3c";
    hud.style.borderColor = ok ? "#2ecc71" : "#e74c3c";
  }

  function setCountryActionButton(visible) {
    if (isAlreadyRegistered()) return;
    injectHud();
    const btn = document.getElementById("rg-confirm-vn-btn");
    if (!btn) return;
    btn.style.display = visible ? "inline-block" : "none";
  }

  function getCaptchaBox() {
    const titleEl = Array.from(document.querySelectorAll("div, span, p, h1, h2, h3")).find((el) => {
      if (!isVisibleEl(el)) return false;
      const r = el.getBoundingClientRect();
      if (r.width < 80 || r.width > 420 || r.height < 16 || r.height > 70) return false;
      const txt = ((el.innerText || el.textContent) || "").trim().toLowerCase();
      return (
        txt.includes("security verification") ||
        txt.includes("slide to complete") ||
        txt.includes("preparing puzzle")
      );
    });

    if (titleEl) {
      let cur = titleEl;
      for (let i = 0; i < 6 && cur && cur.parentElement; i++) {
        cur = cur.parentElement;
        if (!isVisibleEl(cur)) continue;
        const r = cur.getBoundingClientRect();
        if (r.width >= 240 && r.width <= 480 && r.height >= 200 && r.height <= 460) {
          cur.style.position = "fixed";
          cur.style.zIndex = "2147483647";
          return { el: cur, rect: r };
        }
      }
    }

    const nodes = Array.from(document.querySelectorAll("iframe, div, canvas, section")).filter((el) => {
      if (!isVisibleEl(el)) return false;
      const r = el.getBoundingClientRect();
      if (r.width < 220 || r.width > 480 || r.height < 180 || r.height > 460) return false;
      const cls = (el.className || "").toString().toLowerCase();
      const id = (el.id || "").toLowerCase();
      const src = (el.getAttribute("src") || "").toLowerCase();
      const txt = ((el.innerText || el.textContent) || "").toLowerCase();
      return (
        id.includes("captcha") ||
        cls.includes("captcha") ||
        src.includes("captcha") ||
        id.includes("geetest") ||
        cls.includes("geetest") ||
        id.includes("aliyun") ||
        cls.includes("aliyun") ||
        id.includes("slider") ||
        cls.includes("slider") ||
        txt.includes("security verification") ||
        txt.includes("puzzle attempts")
      );
    });

    if (!nodes.length) return null;

    nodes.sort((a, b) => {
      const rA = a.getBoundingClientRect();
      const rB = b.getBoundingClientRect();
      return rA.width * rA.height - rB.width * rB.height;
    });

    const target = nodes[0];
    target.style.position = "fixed";
    target.style.zIndex = "2147483647";

    return {
      el: target,
      rect: target.getBoundingClientRect()
    };
  }

  function findInputByPlaceholder(text) {
    return Array.from(document.querySelectorAll("input")).find((inp) => {
      const r = inp.getBoundingClientRect();
      return (
        r.width > 0 &&
        r.height > 0 &&
        (inp.getAttribute("placeholder") || "").toLowerCase().includes(text.toLowerCase())
      );
    });
  }

  function findCountryTrigger() {
    const byPh = findInputByPlaceholder("country") || findInputByPlaceholder("quốc gia");
    if (byPh && isVisibleEl(byPh)) return byPh;

    const candidates = Array.from(document.querySelectorAll("select, input, div, span, p, button")).filter((el) => {
      if (!isVisibleEl(el)) return false;
      const r = el.getBoundingClientRect();
      if (r.width < 70 || r.height < 22 || r.width > 520 || r.height > 80) return false;
      const ownTxt = (el.innerText || el.textContent || "").replace(/\s+/g, " ").trim().toLowerCase();
      return (
        ownTxt === "country" ||
        ownTxt === "quốc gia" ||
        ownTxt === "select country" ||
        ownTxt === "chọn quốc gia" ||
        ownTxt === "vietnam" ||
        ownTxt === "việt nam" ||
        ownTxt === "viet nam"
      );
    });

    if (!candidates.length) return null;
    candidates.sort(
      (a, b) =>
        a.getBoundingClientRect().width * a.getBoundingClientRect().height -
        b.getBoundingClientRect().width * b.getBoundingClientRect().height
    );
    return candidates[0];
  }

  function computeCountryHoleRect() {
    const trigger = findCountryTrigger();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    if (!trigger) {
      return {
        left: Math.max(16, Math.floor(vw * 0.2)),
        top: Math.max(64, Math.floor(vh * 0.2)),
        right: Math.min(vw - 16, Math.ceil(vw * 0.8)),
        bottom: Math.min(vh - 16, Math.ceil(vh * 0.9))
      };
    }
    const rect = trigger.getBoundingClientRect();
    return {
      left: Math.max(12, rect.left - 36),
      top: Math.max(64, rect.top - 140),
      right: Math.min(vw - 12, rect.right + 36),
      bottom: Math.min(vh - 12, rect.bottom + 420)
    };
  }

  function installCountryClickTracker() {
    if (window.__rgCountryClickTrackerInstalled) return;
    window.__rgCountryClickTrackerInstalled = true;

    let lastRecordedAt = 0;
    const onUserPress = (e) => {
      if (!manualCountryMode || isAlreadyRegistered()) return;
      const target = e.target;
      if (!target) return;
      if (target.closest && target.closest("#rg-auto-hud")) return;
      if (e.isTrusted === false) return;

      const now = Date.now();
      if (now - lastRecordedAt < 120) return;
      lastRecordedAt = now;

      countryClickCount += 1;
      console.log("[RG-AUTO] country user press:", countryClickCount);
      setHud(`Đã bấm ${countryClickCount}/2 — chọn Vietnam rồi sẽ tự bấm Register`);
    };

    document.addEventListener("pointerdown", onUserPress, true);
    document.addEventListener("click", onUserPress, true);
  }

  function startOverlayWatcher() {
    if (window.__rgOverlayWatcherStarted) return;
    window.__rgOverlayWatcherStarted = true;

    const timer = setInterval(() => {
      if (isAlreadyRegistered()) {
        revealPage(false);
        clearInterval(timer);
        window.__rgOverlayWatcherStarted = false;
        return;
      }

      const captchaBox = getCaptchaBox();
      if (captchaBox) {
        setCoverHole(captchaBox.rect, 2, 2, 2, 2);
        return;
      }

      if (manualCountryMode) {
        if (!lockedCountryHole) {
          lockedCountryHole = computeCountryHoleRect();
        }
        setCoverHole(lockedCountryHole, 0, 0, 0, 0);
        return;
      }

      resumeBlocker();
    }, 250);
  }

  function generatePhone() {
    const sixDigits = Math.floor(Math.random() * 1000000).toString().padStart(6, "0");
    return `0974${sixDigits}`;
  }

  function simulateClick(el) {
    if (!el) return;
    try {
      el.scrollIntoView({ block: "center", inline: "nearest" });
    } catch (_) {}
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const opts = {
      bubbles: true,
      cancelable: true,
      view: window,
      clientX: cx,
      clientY: cy,
      button: 0,
      buttons: 1
    };

    try {
      el.dispatchEvent(new PointerEvent("pointerdown", { ...opts, pointerId: 1, pointerType: "mouse" }));
    } catch (_) {}
    ["mousedown", "mouseup", "click"].forEach((t) => {
      try {
        el.dispatchEvent(new MouseEvent(t, opts));
      } catch (_) {}
    });
    try {
      el.dispatchEvent(new PointerEvent("pointerup", { ...opts, pointerId: 1, pointerType: "mouse" }));
    } catch (_) {}

    if (typeof el.click === "function") {
      try {
        el.click();
      } catch (_) {}
    }
  }

  function setInputValue(el, value) {
    if (!el) return;
    el.focus();
    const proto = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value");
    if (proto && proto.set) {
      proto.set.call(el, value);
    } else {
      el.value = value;
    }
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
    el.dispatchEvent(new Event("blur", { bubbles: true }));
  }

  function hasGetCodeButton() {
    return Array.from(document.querySelectorAll("button, span, a, div")).some((el) => {
      const r = el.getBoundingClientRect();
      return (
        r.width > 0 &&
        r.height > 0 &&
        el.children.length === 0 &&
        ["get code", "lấy mã", "gửi mã"].includes((el.textContent || "").trim().toLowerCase())
      );
    });
  }

  function isRegisterFormReady() {
    const bodyText = ((document.body && document.body.innerText) || "").toLowerCase();
    return Boolean(
      findInputByPlaceholder("phone") ||
        findInputByPlaceholder("điện thoại") ||
        findInputByPlaceholder("code") ||
        findInputByPlaceholder("mã") ||
        hasGetCodeButton() ||
        bodyText.includes("email register") ||
        bodyText.includes("đăng ký email")
    );
  }

  async function openRegisterForm() {
    if (isRegisterFormReady()) return;

    const findRegisterLink = () => {
      const all = Array.from(document.querySelectorAll("a, span, div, p, button, label")).filter((el) => {
        if (!isVisibleEl(el)) return false;
        const r = el.getBoundingClientRect();
        if (r.width > 500 || r.height > 120) return false;
        const txt = (el.textContent || "").replace(/\s+/g, " ").trim().toLowerCase();
        return (
          txt.includes("register>>") ||
          txt.includes("register >>") ||
          txt === "register" ||
          txt.includes("email register") ||
          txt.includes("sign up") ||
          txt.includes("đăng ký>>") ||
          txt.includes("đăng ký >>") ||
          txt === "đăng ký"
        );
      });
      all.sort(
        (a, b) =>
          a.getBoundingClientRect().width * a.getBoundingClientRect().height -
          b.getBoundingClientRect().width * b.getBoundingClientRect().height
      );
      return all[0] || null;
    };

    const waitStart = Date.now();
    let regTarget = null;
    while (Date.now() - waitStart < 6000) {
      if (isRegisterFormReady()) return;
      regTarget = findRegisterLink();
      if (regTarget) break;
      await sleep(250);
    }

    if (!regTarget) {
      const loginCandidates = Array.from(document.querySelectorAll("a, span, div, p, button")).filter((el) => {
        if (!isVisibleEl(el)) return false;
        const r = el.getBoundingClientRect();
        if (r.width > 300 || r.height > 100) return false;
        const txt = (el.textContent || "").replace(/\s+/g, " ").trim().toLowerCase();
        return ["login", "log in", "sign in", "đăng nhập"].includes(txt);
      });
      loginCandidates.sort(
        (a, b) =>
          a.getBoundingClientRect().width * a.getBoundingClientRect().height -
          b.getBoundingClientRect().width * b.getBoundingClientRect().height
      );
      const loginBtn = loginCandidates[0];

      if (loginBtn) {
        setHud("Đang bấm Login...");
        simulateClick(loginBtn);
        if (loginBtn.parentElement) simulateClick(loginBtn.parentElement);

        const waitLoginStart = Date.now();
        while (Date.now() - waitLoginStart < 6000) {
          if (isRegisterFormReady()) return;
          regTarget = findRegisterLink();
          if (regTarget) break;
          await sleep(250);
        }
      }
    }

    if (!regTarget && !isRegisterFormReady() && !location.pathname.includes("/login")) {
      setHud("Đang mở trang /login...");
      const redirectParam = encodeURIComponent(
        `${BACKEND_ORIGIN}${PROXY_PREFIX}/#/platform/cloudgame`
      );
      location.href = `${BACKEND_ORIGIN}${PROXY_PREFIX}/login?redirect_uri=${redirectParam}`;
      await sleep(2500);
      regTarget = findRegisterLink();
    }

    if (!isRegisterFormReady()) {
      if (!regTarget) throw new Error("Không tìm thấy nút Register>> / Đăng ký>>");
      setHud("Đang bấm Register>>...");

      const targetsToTry = [regTarget];
      if (regTarget.firstElementChild) targetsToTry.push(regTarget.firstElementChild);
      if (regTarget.parentElement) targetsToTry.push(regTarget.parentElement);

      for (const t of targetsToTry) {
        simulateClick(t);
        await sleep(300);
        if (isRegisterFormReady()) return;
      }

      const start = Date.now();
      while (Date.now() - start < 3500) {
        if (isRegisterFormReady()) break;
        await sleep(250);
      }
    }

    if (!isRegisterFormReady()) {
      throw new Error("Hãy bấm trực tiếp Register>> trên trang");
    }

    await sleep(300);
  }

  function extractOtpCode(data) {
    if (!data) return null;
    if (data.otp) return String(data.otp).trim();
    const m = JSON.stringify(data).match(/\b\d{4,8}\b/);
    return m ? m[0] : null;
  }

  async function pollOtpCode(email, maxAttempts = 40, intervalMs = 2500) {
    for (let i = 1; i <= maxAttempts; i++) {
      setHud(`Chờ OTP (${i}/${maxAttempts}) — nếu có Captcha hãy kéo giải`);
      try {
        const res = await fetch(`${BACKEND_ORIGIN}/api/check-inbox/${encodeURIComponent(email)}?wait=10`);
        const data = await res.json();
        const code = extractOtpCode(data);
        if (code) return code;
      } catch (_) {}
      await sleep(intervalMs);
    }
    return null;
  }

  async function clickRegisterSubmit() {
    markRegisteredDone();
    const btn = Array.from(document.querySelectorAll("button, div, span, a")).find((el) => {
      if (!isVisibleEl(el)) return false;
      const r = el.getBoundingClientRect();
      const txt = (el.textContent || "").trim().toLowerCase();
      return r.width > 50 && r.height > 20 && ["register", "đăng ký"].includes(txt);
    });
    if (btn) simulateClick(btn);
  }

  function waitForTwoClicksCountry(timeoutMs = 120000) {
    return new Promise((resolve) => {
      manualCountryMode = true;
      lockedCountryHole = computeCountryHoleRect();
      countryClickCount = 0;
      setHud("Click 1 mở danh sách, click 2 chọn Vietnam (0/2)");
      setCountryActionButton(true);

      let settled = false;
      const finish = (ok) => {
        if (settled) return;
        settled = true;
        clearInterval(timer);
        forceProceedAfterCountry = null;
        manualCountryMode = false;
        lockedCountryHole = null;
        countryClickCount = 0;
        setCountryActionButton(false);
        resumeBlocker();
        resolve(ok);
      };

      forceProceedAfterCountry = () => finish(true);

      const start = Date.now();
      const timer = setInterval(() => {
        if (countryClickCount >= 2) {
          finish(true);
          return;
        }
        if (Date.now() - start > timeoutMs) {
          finish(false);
        }
      }, 200);
    });
  }

  function closeCenterPopup() {
    const candidates = Array.from(document.querySelectorAll("button, div, span, i, svg, img, a")).filter((el) => {
      if (!isVisibleEl(el)) return false;
      const r = el.getBoundingClientRect();
      if (r.width > 70 || r.height > 70) return false;
      const txt = (el.textContent || "").trim().toLowerCase();
      const cls = (el.getAttribute("class") || "").toLowerCase();
      return ["x", "×", "✕", "✖"].includes(txt) || cls.includes("close");
    });
    if (candidates.length > 0) {
      simulateClick(candidates[0]);
      return true;
    }
    return false;
  }

  function findTopSearchInput() {
    return (
      Array.from(document.querySelectorAll("input")).find((inp) => {
        if (!isVisibleEl(inp)) return false;
        const r = inp.getBoundingClientRect();
        const ph = (inp.getAttribute("placeholder") || "").toLowerCase();
        return ph.includes("search") || ph.includes("tìm");
      }) || null
    );
  }

  function submitSearchSpider() {
    const searchInput = findTopSearchInput();
    if (searchInput) {
      setInputValue(searchInput, "spider");
      searchInput.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", code: "Enter", keyCode: 13, bubbles: true }));
      searchInput.dispatchEvent(new KeyboardEvent("keypress", { key: "Enter", code: "Enter", keyCode: 13, bubbles: true }));
      searchInput.dispatchEvent(new KeyboardEvent("keyup", { key: "Enter", code: "Enter", keyCode: 13, bubbles: true }));

      const searchIcon = searchInput.parentElement
        ? Array.from(searchInput.parentElement.querySelectorAll("button, i, svg, span, div")).find((el) => {
            if (!isVisibleEl(el)) return false;
            const r = el.getBoundingClientRect();
            return r.width > 0 && r.height > 0 && r.right >= searchInput.getBoundingClientRect().right - 45;
          })
        : null;
      if (searchIcon) simulateClick(searchIcon);
    }

    if (!location.pathname.includes("/login") && !window.location.hash.includes("search=spider")) {
      const basePrefix = window.location.href.split("#")[0];
      window.location.href = `${basePrefix}#/platform/cloudgame/categories?search=spider`;
    }
  }

  function getThirdGameCard() {
    // Tìm các thẻ game trên trang categories?search=spider: ưu tiên thẻ có chứa ảnh/tên game và lấy cái thứ 3 (index 2)
    const allCards = Array.from(document.querySelectorAll("div, a, li")).filter((el) => {
      if (!isVisibleEl(el)) return false;
      const r = el.getBoundingClientRect();
      if (r.width < 150 || r.width > 420 || r.height < 110 || r.height > 340) return false;
      const hasImg = Boolean(el.querySelector("img"));
      const txt = ((el.innerText || el.textContent) || "").toLowerCase();
      return hasImg && (txt.includes("spider") || txt.includes("remastered"));
    });

    // Loại bỏ phần tử bọc ngoài chứa nhiều thẻ
    const leafCards = allCards.filter((card) => {
      const childCount = allCards.filter((other) => other !== card && card.contains(other)).length;
      return childCount === 0;
    });

    // Khử trùng lặp theo tọa độ gần nhau
    const unique = [];
    for (const c of leafCards) {
      const r = c.getBoundingClientRect();
      const dup = unique.some((u) => {
        const ur = u.getBoundingClientRect();
        return Math.abs(ur.left - r.left) < 30 && Math.abs(ur.top - r.top) < 30;
      });
      if (!dup) unique.push(c);
    }

    unique.sort((a, b) => {
      const ra = a.getBoundingClientRect();
      const rb = b.getBoundingClientRect();
      if (Math.abs(ra.top - rb.top) > 40) return ra.top - rb.top;
      return ra.left - rb.left;
    });

    if (unique.length >= 3) return unique[2];

    const remastered = unique.find((c) => ((c.innerText || c.textContent) || "").toLowerCase().includes("remastered"));
    return remastered || unique[0] || null;
  }

  function findStartGameButton() {
    const candidates = Array.from(document.querySelectorAll("button, div, span, a")).filter((el) => {
      if (!isVisibleEl(el)) return false;
      const r = el.getBoundingClientRect();
      if (r.width < 80 || r.height < 28) return false;
      const txt = (el.textContent || "").replace(/\s+/g, " ").trim().toLowerCase();
      return txt === "start game" || txt === "play now" || txt === "chơi ngay" || txt === "bắt đầu";
    });
    return candidates[0] || null;
  }

  async function triggerStartGameIfPresent() {
    const startBtn = findStartGameButton();
    if (!startBtn) return false;
    simulateClick(startBtn);
    if (startBtn.parentElement && startBtn.parentElement.tagName !== "BODY") {
      await sleep(150);
      simulateClick(startBtn.parentElement);
    }
    await sleep(1000);
    return true;
  }

  async function autoEnterSpider() {
    markRegisteredDone();
    setHud("Tạo xong! Bước 1: gõ spider tìm kiếm...");
    await sleep(1200);

    for (let i = 0; i < 4; i++) {
      closeCenterPopup();
      await sleep(250);
    }

    // Bước 1 (ảnh 1 -> ảnh 2): gõ "spider" vào ô search và mở danh sách tìm kiếm
    submitSearchSpider();
    await sleep(2000);

    // Bước 2 (ảnh 2 -> ảnh 3): chờ danh sách hiện ra và bấm vào hình game thứ 3
    setHud("Bước 2: đang bấm hình game thứ 3...");
    let card = null;
    const t0 = Date.now();
    while (Date.now() - t0 < 10000) {
      closeCenterPopup();
      card = getThirdGameCard();
      if (card) break;
      await sleep(300);
    }

    if (card) {
      const imgOrTarget = card.querySelector("img") || card;
      simulateClick(imgOrTarget);
      if (card !== imgOrTarget) {
        await sleep(120);
        simulateClick(card);
      }

      // Bước 3 (ảnh 3): chờ trang chi tiết /gamedetail/625 và bấm Start Game
      setHud("Bước 3: đang bấm Start Game...");
      const t1 = Date.now();
      while (Date.now() - t1 < 9000) {
        closeCenterPopup();
        if (findStartGameButton()) break;
        await sleep(300);
      }

      await triggerStartGameIfPresent();
      await sleep(1000);
      await triggerStartGameIfPresent();
    }

    // Mở game xong thì gỡ toàn bộ lớp phủ để chơi
    revealPage(false);
  }

  async function runFlow() {
    if (window.__rgAutoRunning) return;
    if (isAlreadyRegistered()) {
      revealPage(false);
      return;
    }
    window.__rgAutoRunning = true;
    autoSubmittedAfterCountry = false;
    manualCountryMode = false;
    lockedCountryHole = null;
    countryClickCount = 0;
    console.log("[RG-AUTO] runFlow starting");

    while (!document.body) {
      await sleep(50);
    }

    installProxyGuard();
    injectCoverAndBlocker();
    injectHud();
    installCountryClickTracker();
    startOverlayWatcher();

    try {
      setHud("Đang mở form đăng ký...");
      await openRegisterForm();

      setHud("Đang tạo email...");
      const mailRes = await fetch(`${BACKEND_ORIGIN}/api/generate-mail`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({})
      });
      const mailData = await mailRes.json();
      if (!mailRes.ok || !mailData.email) {
        throw new Error(mailData.error || "Không tạo được email");
      }

      setInputValue(findInputByPlaceholder("email"), mailData.email);
      await sleep(150);
      setInputValue(
        findInputByPlaceholder("password") || findInputByPlaceholder("mật khẩu"),
        PASSWORD_DEFAULT
      );
      await sleep(150);
      setInputValue(
        findInputByPlaceholder("phone") || findInputByPlaceholder("điện thoại"),
        generatePhone()
      );
      await sleep(200);

      const getCodeBtn = Array.from(document.querySelectorAll("button, span, a, div")).find((el) => {
        if (!isVisibleEl(el)) return false;
        const r = el.getBoundingClientRect();
        return (
          r.width > 0 &&
          r.height > 0 &&
          el.children.length === 0 &&
          ["get code", "lấy mã", "gửi mã"].includes((el.textContent || "").trim().toLowerCase())
        );
      });
      if (getCodeBtn) simulateClick(getCodeBtn);

      const otpCode = await pollOtpCode(mailData.email);
      if (!otpCode) {
        manualCountryMode = true;
        lockedCountryHole = computeCountryHoleRect();
        countryClickCount = 0;
        setCountryActionButton(true);
        setHud("Chưa nhận được OTP — hãy kéo puzzle và chọn Vietnam", false);
        revealPage(true);
        window.__rgAutoRunning = false;
        return;
      }

      setInputValue(findInputByPlaceholder("code") || findInputByPlaceholder("mã"), otpCode);

      const picked = await waitForTwoClicksCountry();
      if (!picked) {
        manualCountryMode = true;
        lockedCountryHole = computeCountryHoleRect();
        countryClickCount = 0;
        setCountryActionButton(true);
        setHud("Hãy chọn Vietnam rồi bấm Register", false);
        revealPage(true);
        window.__rgAutoRunning = false;
        return;
      }

      if (AUTO_SUBMIT_REGISTER && !autoSubmittedAfterCountry) {
        autoSubmittedAfterCountry = true;
        setHud("Đã chọn Vietnam — đang bấm Register...");
        await sleep(300);
        await clickRegisterSubmit();
        await sleep(1800);

        if (AUTO_ENTER_SPIDER) {
          await autoEnterSpider();
          window.__rgAutoRunning = false;
          return;
        }
      }
    } catch (err) {
      console.error("[SpiderAutoInject]", err);
      setHud("Lỗi: " + err.message, false);
      revealPage(true);
      window.__rgAutoRunning = false;
      return;
    }

    revealPage(false);
    window.__rgAutoRunning = false;
  }

  installProxyGuard();

  const should = shouldRunAuto();
  console.log("[RG-AUTO] shouldRunAuto =", should);
  if (should) {
    runFlow();
  } else if (isAlreadyRegistered()) {
    if (document.body) {
      revealPage(false);
    } else {
      document.addEventListener("DOMContentLoaded", () => revealPage(false), { once: true });
    }
  }
})();
