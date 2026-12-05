/**
 * Cổng thông tin — Public chuyên nghiệp + Workspace CRUD
 * - Menu HOME từ dữ liệu (không ép "Trang chủ")
 * - Bài viết gắn danh mục/menu → lọc theo menu
 * - Trang chủ: giới thiệu, tin mới, thông báo, liên hệ, ảnh hover
 * - Load: hiện khung ngay, dữ liệu đổ sau (không trắng lâu)
 */
(function () {
  'use strict';

  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function el(id) { return document.getElementById(id); }

  // Công tắc giao diện sáng/tối. Dùng event delegation để nút vẫn hoạt động
  // ổn định kể cả khi phần chân trang được dựng lại bởi các chức năng khác.
  function initThemeToggle() {
    var enabled = false;
    try { enabled = localStorage.getItem('pbm_dark_mode') === '1'; } catch (e) {}
    function syncTheme(on) {
      document.body.classList.toggle('dark-mode', !!on);
      var btn = el('themeToggle');
      if (btn) {
        btn.setAttribute('aria-checked', on ? 'true' : 'false');
        btn.setAttribute('aria-label', on ? 'Tắt chế độ nền tối' : 'Bật chế độ nền tối');
        btn.setAttribute('title', on ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối');
        var label = btn.querySelector('.theme-toggle-label');
        if (label) label.textContent = on ? 'Nền sáng' : 'Nền tối';
      }
      try { localStorage.setItem('pbm_dark_mode', on ? '1' : '0'); } catch (e) {}
    }
    syncTheme(enabled);
    document.addEventListener('click', function (event) {
      var btn = event.target && event.target.closest ? event.target.closest('#themeToggle') : null;
      if (!btn) return;
      event.preventDefault();
      syncTheme(!document.body.classList.contains('dark-mode'));
    });
  }
  initThemeToggle();
  function setHtml(sel, html) {
    var n = $(sel);
    if (!n) return;
    n.classList.remove('is-dim-loading');
    n.innerHTML = html;
    renderIcons(n);
  }
  function renderIcons(root) { if (window.lucide && typeof window.lucide.createIcons === 'function') window.lucide.createIcons({ root: root || document, attrs: { 'stroke-width': 1.8 } }); }
  function setText(sel, text) { var n = $(sel); if (n) n.textContent = text; }
  function show(sel) { var n = $(sel); if (n) n.classList.remove('hidden'); }
  function hide(sel) { var n = $(sel); if (n) n.classList.add('hidden'); }
  function on(id, ev, fn) { var n = el(id); if (n) n.addEventListener(ev, fn); }

  // Khóa nút theo từng thao tác; tránh đếm trùng click + submit + fetch.
  var recentActionButton = null;
  function markButtonBusy(button) {
    if (!button || button.tagName !== 'BUTTON') return;
    var hadPendingUnlock = !!button.__busyTimer;
    if (button.__busyTimer) { clearTimeout(button.__busyTimer); button.__busyTimer = null; }
    if (!button.__busyCount) {
      // Nếu đang nối tiếp API, giữ trạng thái disabled ban đầu thay vì ghi nhận
      // trạng thái disabled tạm thời do chính loading tạo ra.
      if (!hadPendingUnlock) button.__wasDisabled = button.disabled;
      button.classList.add('is-loading');
      button.setAttribute('aria-busy', 'true');
      button.disabled = true;
    }
    button.__busyCount = (button.__busyCount || 0) + 1;
  }
  function releaseButtonBusy(button) {
    if (!button || !button.__busyCount) return;
    button.__busyCount = Math.max(0, button.__busyCount - 1);
    if (button.__busyCount) return;
    button.__busyTimer = setTimeout(function () {
      if (button.__busyCount) return;
      button.classList.remove('is-loading');
      button.removeAttribute('aria-busy');
      button.disabled = !!button.__wasDisabled;
      button.__busyTimer = null;
    }, 250);
  }
  function setActionContext(button) {
    if (!button || button.tagName !== 'BUTTON') return;
    recentActionButton = button;
    button.__fetchStarted = false;
    button.__busyReserved = true;
    markButtonBusy(button);
    (function clearContext() {
      setTimeout(function () {
        if (button.__fetchStarted && button.__busyCount > 0) return clearContext();
        if (recentActionButton === button) recentActionButton = null;
        if (!button.__fetchStarted && button.__busyCount > 0) {
          button.__busyReserved = false;
          releaseButtonBusy(button);
        }
      }, 1200);
    })();
  }
  document.addEventListener('click', function (event) {
    var button = event.target && event.target.closest ? event.target.closest('button') : null;
    if (!button || button.disabled) return;
    // Điều hướng menu / UI chrome: không gắn spinner loading
    if (button.matches(
      '[data-home], [data-side], [data-go], [data-share], [data-close],' +
      ' .post-share-btn, .img-lightbox-x, .side-close, .burger,' +
      ' #sideToggle, #sideClose, #pubBurger, #themeToggle, #backPub, #sharePostBtn'
    )) return;
    // Nút submit được quản lý duy nhất ở sự kiện submit của form.
    if (button.type === 'submit' || (button.form && (!button.type || button.type === 'submit'))) return;
    setActionContext(button);
  }, true);
  document.addEventListener('submit', function (event) {
    var form = event.target;
    var button = event.submitter || (form && form.querySelector('button[type="submit"],button:not([type])'));
    if (!button || button.disabled) return;
    setActionContext(button);
  }, true);
  function trackedFetch(input, init) {
    var button = recentActionButton;
    if (button) {
      button.__fetchStarted = true;
      // Lần fetch đầu dùng lượt khóa đã tạo bởi click/submit; fetch tiếp theo
      // trong cùng chuỗi promise mới tăng bộ đếm riêng.
      if (button.__busyReserved) button.__busyReserved = false;
      else markButtonBusy(button);
    }
    var requestInit = Object.assign({}, init || {});
    var controller = window.AbortController ? new AbortController() : null;
    if (controller && !requestInit.signal) requestInit.signal = controller.signal;
    var timeoutId = setTimeout(function () {
      if (controller) controller.abort();
    }, 60000);
    return window.fetch(input, requestInit).catch(function (err) {
      if (err && err.name === 'AbortError') {
        throw new Error('Máy chủ phản hồi quá lâu (60 giây). Vui lòng kiểm tra Cloudflare Worker và Apps Script rồi thử lại.');
      }
      throw err;
    }).finally(function () {
      clearTimeout(timeoutId);
      if (button) releaseButtonBusy(button);
    });
  }

  var state = {
    token: sessionStorage.getItem('school_token') || '',
    user: null, config: {}, menus: [], apps: [], posts: [], categories: [],
    isAdmin: false, mode: 'public', viewingPostId: null,
    publicView: { type: 'home' }
  };


  function postShareUrl(postId) {
    // Chỉ URL sạch: không kèm tiêu đề, hash hay query cũ
    var id = encodeURIComponent(String(postId || '').trim());
    try {
      var path = window.location.pathname || '/';
      return window.location.origin + path + '?post=' + id;
    } catch (e) {
      var base = String(window.location.href || '').split('?')[0].split('#')[0];
      return base + '?post=' + id;
    }
  }

  function copyPostLink(postId) {
    var link = postShareUrl(postId);
    function done() { toast('Đã sao chép link bài viết'); }
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(link).then(done).catch(function () {
          window.prompt('Sao chép link:', link);
        });
        return;
      }
    } catch (e) {}
    window.prompt('Sao chép link:', link);
  }

  function readDeepPostId() {
    try {
      var q = new URLSearchParams(window.location.search || '');
      var id = q.get('post') || q.get('p') || '';
      if (id) return String(id);
    } catch (e) {}
    try {
      var h = String(window.location.hash || '');
      var m = h.match(/#post[=\/]([A-Za-z0-9_-]+)/i);
      if (m) return m[1];
    } catch (e2) {}
    return '';
  }

  function clearDeepPostFromUrl() {
    try {
      var u = new URL(window.location.href);
      if (!u.searchParams.has('post') && !u.searchParams.has('p') && !/#post/i.test(u.hash || '')) return;
      u.searchParams.delete('post');
      u.searchParams.delete('p');
      if (/#post/i.test(u.hash || '')) u.hash = '';
      window.history.replaceState({}, '', u.pathname + u.search + u.hash);
    } catch (e) {}
  }

  function restorePublicView() {
    state.viewingPostId = null;
    clearDeepPostFromUrl();
    var v = state.publicView || { type: 'home' };
    if (v.type === 'menu' && v.title) {
      renderMenuPosts(v.title, v.page || 1, v.keyword || '');
      return;
    }
    renderPublicHome();
  }


  // Lucide Icons: lưu tên icon dạng kebab-case trong Google Sheets.
  function icon(n) {
    var name = String(n || 'link').trim().toLowerCase();
    var aliases = { house: 'home', school: 'school', book: 'book-open', chart: 'chart-column', file: 'file-text' };
    name = aliases[name] || name;
    return '<i data-lucide="' + esc(name) + '" class="menu-lucide" aria-hidden="true"></i>';
  }

  var MENU_ICON_CHOICES = [
    'home','school','building-2','graduation-cap','book-open','book','library','notebook-text',
    'newspaper','file-text','files','folder','folder-open','image','images','camera','video',
    'bell','megaphone','calendar-days','calendar-check','clock','users','user-round','contact',
    'clipboard-list','clipboard-check','list-checks','chart-column','chart-pie','bar-chart-3',
    'monitor','laptop','computer','wifi','globe','link','external-link','settings','sliders-horizontal',
    'shield-check','lock-keyhole','info','circle-help','map-pin','phone','mail','heart-handshake',
    'trophy','medal','lightbulb','sparkles','database','cloud','download','upload','printer','search'
  ];
  function isMaintenance(cfg) {
    cfg = cfg || state.config || {};
    var v = cfg.maintenanceMode;
    return v === true || String(v).toLowerCase() === 'true' || String(v) === '1';
  }

  function cfgOn(key, defYes) {
    var v = state.config && state.config[key];
    if (v === undefined || v === null || v === '') return defYes !== false;
    return !(String(v) === '0' || String(v).toLowerCase() === 'false' || String(v) === 'OFF');
  }
  function cfgNum(key, def) {
    var n = Number(state.config && state.config[key]);
    return (isFinite(n) && n > 0) ? n : def;
  }

  /** Icon ứng dụng: iconUrl là tên lucide hoặc URL ảnh */
  function appIconHtml(a, sizeClass) {
    var raw = String((a && a.iconUrl) || '').trim();
    var bg = color((a && a.title) || 'A');
    var cls = 'badge-ico' + (sizeClass ? (' ' + sizeClass) : '');
    if (/^https?:\/\//i.test(raw)) {
      return '<span class="' + cls + '" style="background:#fff;padding:0;overflow:hidden">' +
        '<img src="' + esc(raw) + '" alt="" style="width:100%;height:100%;object-fit:cover"></span>';
    }
    if (raw && raw.indexOf(' ') < 0 && raw.length < 40) {
      return '<span class="' + cls + '" style="background:' + bg + '">' + icon(raw) + '</span>';
    }
    var letter = ((a && a.title) || 'A').charAt(0).toUpperCase();
    return '<span class="' + cls + '" style="background:' + bg + '">' + esc(letter) + '</span>';
  }

  function color(seed) {
    var c = ['#1e4a8c', '#0f766e', '#b45309', '#6d28d9', '#be123c', '#0369a1', '#15803d', '#c2410c'];
    var h = 0, s = String(seed || 'A'), i;
    for (i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
    return c[h % c.length];
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (ch) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch];
    });
  }
  function toast(msg) {
    var n = el('toast');
    if (!n) return;
    n.textContent = msg; n.classList.add('show');
    setTimeout(function () { n.classList.remove('show'); }, 2500);
  }

  function normalizeLogoUrl(value) {
    var url = String(value || '').trim();
    if (!url) return '';
    // Nhận diện các dạng link chia sẻ Google Drive.
    var m = url.match(/drive\.google\.com\/file\/d\/([\w-]+)/i) ||
            url.match(/drive\.google\.com\/(?:open|uc|thumbnail)[^#]*[?&]id=([\w-]+)/i) ||
            url.match(/[?&]id=([\w-]+)/i);
    if (m && /drive\.google\.com/i.test(url)) {
      return 'https://drive.google.com/thumbnail?id=' + m[1] + '&sz=w512';
    }
    return url;
  }

  function logoUrlCandidates(value) {
    var raw = String(value || '').trim();
    if (!raw) return [];
    var idMatch = raw.match(/drive\.google\.com\/file\/d\/([\w-]+)/i) ||
                  raw.match(/[?&]id=([\w-]+)/i);
    if (idMatch && /drive\.google\.com/i.test(raw)) {
      var id = idMatch[1];
      return [
        'https://drive.google.com/thumbnail?id=' + id + '&sz=w512',
        'https://drive.google.com/uc?export=view&id=' + id,
        'https://lh3.googleusercontent.com/d/' + id
      ];
    }
    return [raw];
  }

  function applyLogo() {
    var configuredUrl = String(state.config && state.config.logoUrl || '').trim();
    var candidates = logoUrlCandidates(configuredUrl);
    ['pub', 'side'].forEach(function (p) {
      var img = el(p + 'LogoImg');
      var svg = el(p + 'LogoSvg');
      if (!img) return;
      if (!candidates.length) {
        img.removeAttribute('src');
        img.classList.add('hidden');
        if (svg) svg.classList.remove('hidden');
        return;
      }
      var index = 0;
      function tryNext() {
        index++;
        if (index < candidates.length) {
          img.src = candidates[index];
          return;
        }
        img.removeAttribute('src');
        img.classList.add('hidden');
        if (svg) svg.classList.remove('hidden');
      }
      img.onerror = tryNext;
      img.classList.remove('hidden');
      if (svg) svg.classList.add('hidden');
      img.src = candidates[0];
    });
  }

  function uploadFileInput(file) {
    return new Promise(function (resolve, reject) {
      if (!file) return reject(new Error('Chưa chọn file'));
      var isImage = /^image\//i.test(file.type || '');
      var isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name || '');
      if (!isImage && !isPdf) return reject(new Error('Chỉ nhận file ảnh hoặc PDF'));
      // PDF tối đa 100MB; ảnh vẫn nén client-side
      if (isPdf && file.size > 100 * 1024 * 1024) {
        return reject(new Error('PDF tối đa 100MB. File lớn nên tải lên Drive rồi dán link.'));
      }
      if (isImage && file.size > 15 * 1024 * 1024) {
        return reject(new Error('Ảnh tối đa 15MB (sẽ tự nén).'));
      }

      var reader = new FileReader();
      reader.onerror = function () { reject(new Error('Không đọc được file')); };
      reader.onload = function () {
        if (isPdf) {
          var dataUrl = String(reader.result || '');
          var base64 = dataUrl.replace(/^data:[^;]+;base64,/, '');
          // Lưu ý: payload base64 lớn có thể bị giới hạn bởi GAS/Worker (~vài chục MB thực tế)
          if (file.size > 25 * 1024 * 1024) {
            toast('PDF lớn — đang gửi lên máy chủ, có thể mất vài chục giây…');
          }
          api('uploadImage', {
            fileName: file.name || ('doc_' + Date.now() + '.pdf'),
            mimeType: 'application/pdf',
            base64: base64
          }).then(resolve).catch(function (err) {
            var msg = (err && err.message) || 'Lỗi upload PDF';
            if (/payload|too large|limit|memory|timeout|Failed to fetch|network/i.test(msg) || file.size > 15 * 1024 * 1024) {
              reject(new Error('Không gửi được PDF lớn qua API. Hãy tải PDF lên Google Drive, bật chia sẻ, rồi dùng nút «+ Thêm URL PDF».'));
            } else {
              reject(err);
            }
          });
          return;
        }
        var img = new Image();
        img.onload = function () {
          var maxW = 1600;
          var w = img.width, h = img.height;
          if (w > maxW) { h = Math.round(h * maxW / w); w = maxW; }
          var canvas = document.createElement('canvas');
          canvas.width = w; canvas.height = h;
          var ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, w, h);
          var dataUrl = canvas.toDataURL('image/jpeg', 0.82);
          var base64 = dataUrl.replace(/^data:[^;]+;base64,/, '');
          if (base64.length > 3.5 * 1024 * 1024) {
            dataUrl = canvas.toDataURL('image/jpeg', 0.65);
            base64 = dataUrl.replace(/^data:[^;]+;base64,/, '');
          }
          api('uploadImage', {
            fileName: (file.name || 'img').replace(/\.\w+$/, '') + '.jpg',
            mimeType: 'image/jpeg',
            base64: base64
          }).then(resolve).catch(reject);
        };
        img.onerror = function () { reject(new Error('File ảnh không hợp lệ')); };
        img.src = String(reader.result || '');
      };
      reader.readAsDataURL(file);
    });
  }

  function api(action, data) {
    var url = window.APP_CONFIG && window.APP_CONFIG.API_URL;
    if (!url || String(url).indexOf('YOUR-WORKER') >= 0) {
      return Promise.reject(new Error('Chưa cấu hình API_URL'));
    }
    return trackedFetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action: action, data: Object.assign({}, data || {}, { token: state.token }) })
    }).then(function (r) { return r.json(); }).then(function (j) {
      if (!j.ok) throw new Error(j.error || 'Lỗi API');
      return j.data;
    });
  }

  // Gọi API bằng token vừa xác thực lại; không thay đổi phiên đăng nhập hiện tại.
  function apiWithToken(action, data, token) {
    var url = window.APP_CONFIG && window.APP_CONFIG.API_URL;
    if (!url) return Promise.reject(new Error('Chưa cấu hình API_URL'));
    return trackedFetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action: action, data: Object.assign({}, data || {}, { token: token }) })
    }).then(function (r) { return r.json(); }).then(function (j) {
      if (!j.ok) throw new Error(j.error || 'Lỗi API');
      return j.data;
    });
  }

  // Hộp đăng nhập lại độc lập: bắt buộc nhập cả tài khoản và mật khẩu,
  // xác thực tại GAS, sau đó dùng token mới chỉ cho đúng thao tác nguy hiểm.
  // Đăng nhập lại bằng giao diện cùng kiểu với form đăng nhập ban đầu.
  // Token xác thực mới chỉ được dùng cho đúng thao tác nhạy cảm, không thay phiên hiện tại.
  function confirmAdminReauth(action, data, title, description) {
    return new Promise(function (resolve) {
      var old = document.getElementById('freshAuthDialog');
      if (old) old.remove();
      var wrap = document.createElement('div');
      wrap.id = 'freshAuthDialog';
      wrap.className = 'overlay reauth-overlay';
      wrap.style.zIndex = '20000';
      wrap.innerHTML =
        '<div class="overlay-bg" id="freshAuthBg"></div>' +
        '<div class="dialog reauth-dialog" role="dialog" aria-modal="true" aria-labelledby="freshAuthTitle">' +
          '<button type="button" class="x" id="freshAuthClose" aria-label="Đóng">×</button>' +
          '<div class="dialog-ico">🔐</div>' +
          '<p class="eyebrow">XÁC THỰC BẢO MẬT</p>' +
          '<h2 id="freshAuthTitle">' + esc(title || 'Đăng nhập lại') + '</h2>' +
          '<p class="dim">' + esc(description || 'Đăng nhập bằng tài khoản ADMIN để xác nhận thao tác.') + '</p>' +
          '<form id="freshAuthForm" autocomplete="off">' +
            '<label>Tên đăng nhập<input id="freshAuthUsername" name="username" autocomplete="username" required></label>' +
            '<label>Mật khẩu<input id="freshAuthPassword" name="password" type="password" autocomplete="current-password" required></label>' +
            '<p class="err" id="freshAuthError" role="alert"></p>' +
            '<button type="submit" class="btn btn-primary full" id="freshAuthSubmit">Đăng nhập xác nhận</button>' +
            '<button type="button" class="btn btn-outline full" id="freshAuthCancel">Đóng</button>' +
          '</form></div>';
      document.body.appendChild(wrap);
      var form = document.getElementById('freshAuthForm');
      var username = document.getElementById('freshAuthUsername');
      var password = document.getElementById('freshAuthPassword');
      var submit = document.getElementById('freshAuthSubmit');
      var error = document.getElementById('freshAuthError');
      var finished = false;
      function close(value) {
        if (finished) return;
        finished = true;
        wrap.remove();
        resolve(value);
      }
      document.getElementById('freshAuthCancel').onclick = function () { close(null); };
      document.getElementById('freshAuthClose').onclick = function () { close(null); };
      document.getElementById('freshAuthBg').onclick = function () { close(null); };
      form.addEventListener('submit', function (ev) {
        ev.preventDefault();
        error.textContent = '';
        submit.disabled = true;
        submit.textContent = 'Đang xác thực…';
        var loginUrl = window.APP_CONFIG && window.APP_CONFIG.API_URL;
        if (!loginUrl) {
          error.textContent = 'Chưa cấu hình địa chỉ API.';
          submit.disabled = false;
          submit.textContent = 'Đăng nhập và thực hiện';
          return;
        }
        trackedFetch(loginUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify({
            action: 'login',
            data: { username: username.value.trim(), password: password.value }
          })
        }).then(function (r) { return r.json(); }).then(function (j) {
          if (!j.ok) throw new Error(j.error || 'Tên đăng nhập hoặc mật khẩu không đúng.');
          if (!j.data || !j.data.user || j.data.user.groupCode !== 'ADMIN') {
            throw new Error('Tài khoản vừa nhập không có quyền ADMIN.');
          }
          var freshToken = j.data.token;
          function revokeFreshToken() {
            return trackedFetch(loginUrl, {
              method: 'POST',
              headers: { 'Content-Type': 'text/plain;charset=utf-8' },
              body: JSON.stringify({ action: 'logout', data: { token: freshToken } })
            }).catch(function () {});
          }
          return apiWithToken(action, data || {}, freshToken).then(function (result) {
            return revokeFreshToken().then(function () { return result; });
          }, function (actionError) {
            return revokeFreshToken().then(function () { throw actionError; });
          });
        }).then(function (result) {
          password.value = '';
          close(result);
        }).catch(function (err) {
          error.textContent = err.message || 'Không thể xác thực.';
          password.value = '';
          submit.disabled = false;
          submit.textContent = 'Đăng nhập và thực hiện';
          password.focus();
        });
      });
      setTimeout(function () { username.focus(); }, 50);
    });
  }


  var PUBLIC_CACHE_KEY = 'pbm_public_bootstrap_v1';
  var PUBLIC_CACHE_MAX_AGE = 10 * 60 * 1000; // 10 phút vẫn dùng để hiện ngay

  function savePublicCache(d) {
    try {
      if (!d || !d.config) return;
      var payload = {
        t: Date.now(),
        config: d.config || {},
        menus: d.menus || [],
        apps: d.apps || [],
        posts: d.posts || [],
        categories: d.categories || []
      };
      localStorage.setItem(PUBLIC_CACHE_KEY, JSON.stringify(payload));
    } catch (e) {}
  }

  function loadPublicCache() {
    try {
      var raw = localStorage.getItem(PUBLIC_CACHE_KEY);
      if (!raw) return null;
      var o = JSON.parse(raw);
      if (!o || !o.config) return null;
      // Cho phép hiện cache cũ; vẫn refresh API phía sau
      return {
        config: o.config || {},
        menus: o.menus || [],
        apps: o.apps || [],
        posts: o.posts || [],
        categories: o.categories || [],
        user: null,
        isAdmin: false,
        _cachedAt: o.t || 0
      };
    } catch (e) { return null; }
  }

  function apply(d, withUser) {
    state.config = d.config || state.config || {};
    state.menus = (d.menus || []).filter(function (m) { return String(m.status) !== 'OFF'; });
    state.apps = dedupe(d.apps || []);
    state.posts = d.posts || [];
    state.categories = d.categories || defaultCategories();
    // Chỉ cập nhật user/isAdmin khi đăng nhập (withUser=true)
    // Không xóa quyền admin khi load dữ liệu trang công khai
    if (withUser) {
      state.user = d.user || null;
      state.isAdmin = !!d.isAdmin;
    }
  }

  function defaultCategories() {
    return [
      { categoryId: 'C_TB', name: 'Thông báo' },
      { categoryId: 'C_HD', name: 'Hoạt động' },
      { categoryId: 'C_CD', name: 'Chuyên đề' },
      { categoryId: 'C_VB', name: 'Văn bản' }
    ];
  }

  function dedupe(list) {
    var seen = {}, out = [];
    (list || []).forEach(function (a) {
      if (String(a.status) === 'OFF') return;
      var k = (String(a.title || '') + '|' + String(a.url || '')).toLowerCase();
      if (seen[k]) return;
      seen[k] = 1; out.push(a);
    });
    return out;
  }

  /** Menu công khai — không tự thêm "Trang chủ" */
  function homeMenus() {
    return state.menus
      .filter(function (m) {
        var loc = String(m.location || '').toUpperCase();
        if (loc !== 'HOME') return false;
        // bỏ các id trang chủ trùng
        if (m.menuId === 'M_HOME' || m.menuId === 'HOME') return false;
        if (String(m.title || '').trim().toLowerCase() === 'trang chủ') return false;
        return true;
      })
      .sort(function (a, b) { return Number(a.sortOrder || 0) - Number(b.sortOrder || 0); });
  }

  function categoryNames() {
    var fromCat = (state.categories || []).map(function (c) { return c.name; });
    var fromMenus = homeMenus().map(function (m) { return m.title; });
    var set = {};
    fromCat.concat(fromMenus).forEach(function (n) {
      if (n) set[n] = 1;
    });
    var list = Object.keys(set);
    return list.length ? list : ['Thông báo', 'Hoạt động', 'Chuyên đề', 'Văn bản'];
  }

  function postsByCategory(name) {
    return (state.posts || []).filter(function (p) {
      return String(p.category || '').trim().toLowerCase() === String(name || '').trim().toLowerCase();
    });
  }


  function extractDriveId(u) {
    u = String(u || '').trim();
    if (!u) return '';
    var m1 = u.match(/[?&]id=([a-zA-Z0-9_-]{10,})/);
    var m2 = u.match(/\/d\/([a-zA-Z0-9_-]{10,})/);
    var m3 = u.match(/\/file\/d\/([a-zA-Z0-9_-]{10,})/);
    var m4 = u.match(/thumbnail\?id=([a-zA-Z0-9_-]{10,})/);
    var m5 = u.match(/googleusercontent\.com\/d\/([a-zA-Z0-9_-]{10,})/);
    if (m1) return m1[1];
    if (m2) return m2[1];
    if (m3) return m3[1];
    if (m4) return m4[1];
    if (m5) return m5[1];
    if (/^[a-zA-Z0-9_-]{25,}$/.test(u)) return u;
    return '';
  }

  /** Chỉ đổi URL Google Drive → lh3 (như bản gốc). Link ảnh ngoài giữ nguyên. */
  function fixDriveUrl(u) {
    u = String(u || '').trim();
    if (!u) return u;
    var id = extractDriveId(u);
    if (!id) return u;
    return 'https://lh3.googleusercontent.com/d/' + id + '=w1600';
  }

  /** URL dùng hiển thị public: Drive thì fix, còn lại giữ nguyên */
  function publicImgSrc(u) {
    u = String(u || '').trim();
    if (!u) return '';
    if (/drive\.google|googleusercontent|docs\.google|thumbnail\?id=/i.test(u) || extractDriveId(u)) {
      return fixDriveUrl(u);
    }
    return u;
  }

  /** Chuỗi URL dự phòng khi ảnh Drive / link lỗi (quan trọng khi chưa đăng nhập) */
  function imgFallbackList(u) {
    u = String(u || '').trim();
    var list = [];
    function add(x) {
      x = String(x || '').trim();
      if (x && list.indexOf(x) < 0) list.push(x);
    }
    add(u);
    add(publicImgSrc(u));
    var id = extractDriveId(u);
    if (id) {
      add('https://lh3.googleusercontent.com/d/' + id + '=w1600');
      add('https://lh3.googleusercontent.com/d/' + id);
      add('https://drive.google.com/thumbnail?id=' + id + '&sz=w1600');
      add('https://drive.google.com/uc?export=view&id=' + id);
    }
    return list;
  }

  // Thử lần lượt các URL dự phòng; hết mới gắn no-img (hiện chữ tiêu đề)
  window.__thumbFb = function (img) {
    if (!img) return;
    var raw = img.getAttribute('data-fbs') || '';
    var list = raw ? raw.split('|') : [];
    var i = Number(img.dataset.fbI || 0);
    if (i < list.length) {
      img.dataset.fbI = String(i + 1);
      img.src = list[i];
      return;
    }
    img.style.display = 'none';
    if (img.parentNode) {
      img.parentNode.classList.remove('is-loading');
      img.parentNode.classList.add('no-img');
      // Icon chờ → icon trống, không dùng tên bài
      var wait = img.parentNode.querySelector('.post-thumb-wait');
      if (wait) wait.innerHTML = '<span class="post-thumb-ico">🖼️</span>';
    }
  };

  function imgTag(src, extraClass) {
    var list = imgFallbackList(src);
    if (!list.length) return '';
    var primary = list[0];
    var rest = list.slice(1);
    var cls = extraClass ? (' class="' + extraClass + '"') : '';
    var fb = rest.length ? ' data-fbs="' + esc(rest.join('|')) + '"' : '';
    return '<img' + cls + ' src="' + esc(primary) + '" alt="" loading="lazy" decoding="async"' + fb +
      ' onload="var p=this.parentNode;if(p)p.classList.remove(\'is-loading\');"' +
      ' onerror="window.__thumbFb&&window.__thumbFb(this)">';
  }

  function youtubeId(url) {
    if (!url) return '';
    var m = String(url).match(/(?:youtu\.be\/|v=|\/embed\/|shorts\/)([A-Za-z0-9_-]{6,})/);
    return m ? m[1] : '';
  }


  /** Ảnh xem trước từ file Drive (kể cả PDF) */
  function driveThumbUrl(idOrUrl) {
    var id = extractDriveId(idOrUrl) || String(idOrUrl || '').trim();
    if (!id || !/^[a-zA-Z0-9_-]{10,}$/.test(id)) return '';
    return 'https://drive.google.com/thumbnail?id=' + id + '&sz=w1000';
  }

  /** Lấy URL ảnh minh họa: thumbnailUrl hoặc trang đầu PDF trên Drive */
  function resolvePostThumb(p) {
    var thumb = String((p && p.thumbnailUrl) || '').trim();
    if (thumb) {
      // Link PDF Drive → dùng thumbnail Google tạo sẵn
      if (/\.pdf(\?|#|$)/i.test(thumb) || /drive\.google\.com\/file\/d\//i.test(thumb)) {
        var t = driveThumbUrl(thumb);
        if (t) return t;
      }
      // Không dùng form làm thumb
      if (/docs\.google\.com\/forms/i.test(thumb)) return '';
      return thumb;
    }
    var html = String((p && p.contentHtml) || '');
    if (!html) return '';
    // Ảnh trong nội dung
    var reImg = /src=["'](https?:[^"']+)["']/gi;
    var m;
    while ((m = reImg.exec(html))) {
      if (isImageUrl(m[1])) return m[1];
    }
    // PDF Drive trong media-pdf / iframe
    var rePdf = /drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]{10,})/i;
    var mp = html.match(rePdf);
    if (mp) return driveThumbUrl(mp[1]);
    var reId = /[?&]id=([a-zA-Z0-9_-]{10,})/i;
    if (/media-pdf|application\/pdf|\.pdf/i.test(html)) {
      var mi = html.match(reId);
      if (mi) return driveThumbUrl(mi[1]);
    }
    return '';
  }

  function isImageUrl(u) {
    u = String(u || '').trim();
    if (!u) return false;
    // PDF / form không phải ảnh minh họa
    if (/\.pdf(\?|#|$)/i.test(u) || /docs\.google\.com\/forms/i.test(u)) return false;
    if (/\.(jpe?g|png|gif|webp|bmp|svg)(\?|#|$)/i.test(u)) return true;
    if (/lh3\.googleusercontent\.com|googleusercontent\.com\/d\//i.test(u)) return true;
    if (/drive\.google\.com\/(uc|file|open|thumbnail)/i.test(u)) return true;
    if (/\/thumbnail\?id=/i.test(u)) return true;
    if (extractDriveId(u)) return true;
    return false;
  }

  function processBodyText(text) {
    if (!text) return '';
    // Escape trước, sau đó khôi phục link/ảnh từ URL thuần
    var escaped = esc(String(text));
    // URL pattern (http/https)
    var urlRe = /(https?:\/\/[^\s<>"']+)/gi;
    escaped = escaped.replace(urlRe, function (url) {
      if (isImageUrl(url)) {
        return '</p><p class="media-img"><img src="' + url + '" alt="" loading="lazy"></p><p>';
      }
      return '<a href="' + url + '" target="_blank" rel="noopener">' + url + '</a>';
    });
    // Tách đoạn theo \n\n
    return escaped.split(/\n{2,}/).map(function (p) {
      p = p.replace(/\n/g, '<br>');
      // dọn <p> rỗng do chèn ảnh
      if (!p.replace(/<br>/g, '').trim()) return '';
      return '<p>' + p + '</p>';
    }).filter(Boolean).join('');
  }

  function buildContentHtml(text, imageUrl, videoUrl) {
    var html = '';
    if (imageUrl) {
      html += '<p class="media-img"><img src="' + esc(imageUrl) + '" alt="" loading="lazy"></p>';
    }
    var yid = youtubeId(videoUrl);
    if (yid) {
      html += '<div class="media-video"><iframe src="https://www.youtube.com/embed/' + yid +
        '" title="Video" allowfullscreen loading="lazy"></iframe></div>';
    } else if (videoUrl && /\.(mp4|webm)(\?|$)/i.test(videoUrl)) {
      html += '<p class="media-video"><video src="' + esc(videoUrl) + '" controls></video></p>';
    }
    if (text) {
      html += processBodyText(text);
    }
    return html;
  }

  function buildPdfEmbed(url, title) {
    url = String(url || '').trim();
    if (!url) return '';

    // Google Forms: không nhúng iframe để tránh khung trắng/cookie bị Safari chặn.
    // Chỉ hiển thị một nút Open Tab mở biểu mẫu trong tab mới.
    if (/^(https?:\/\/)?docs\.google\.com\/forms\//i.test(url)) {
      var formOpen = url;
      if (!/^https?:\/\//i.test(formOpen)) formOpen = 'https://' + formOpen;
      formOpen = formOpen.replace(/[?&]embedded=true(?:&|$)/i, '').replace(/[?&]$/, '');
      formOpen = formOpen.replace(/\/(?:edit|viewform)(?:\?.*)?$/i, '/viewform');
      if (!/\/viewform(?:[?#]|$)/i.test(formOpen)) formOpen = formOpen.replace(/\/$/, '') + '/viewform';
      return '<a class="form-open-link" href="' + esc(formOpen) + '" target="_blank" rel="noopener noreferrer">Open Tab ↗</a>';
    }

    // PDF trên Google Drive phải dùng /preview; tuyệt đối không dùng URL lh3
    // dành cho ảnh (lh3.googleusercontent.com/...=w1600).
    var id = '';
    var m = url.match(/[?&]id=([a-zA-Z0-9_-]{10,})/) ||
      url.match(/\/(?:file\/)?d\/([a-zA-Z0-9_-]{10,})/) ||
      url.match(/lh3\.googleusercontent\.com\/d\/([a-zA-Z0-9_-]{10,})/);
    if (m) id = m[1];
    var isDrive = !!id || /drive\.google\.com/i.test(url);
    var src = id
      ? 'https://drive.google.com/file/d/' + id + '/preview'
      : url;
    // Link Drive dạng open?id=... nhưng chưa lấy được ID thì chuẩn hóa lại.
    if (!id && isDrive) src = url.replace(/\/view(?:\?.*)?$/i, '/preview');
    var label = title || 'Tài liệu PDF';
    var openUrl = id
      ? 'https://drive.google.com/file/d/' + id + '/view'
      : url;
    return '<div class="media-pdf">' +
      '<div class="media-pdf-head"><span>📄 ' + esc(label) + '</span>' +
      '<a href="' + esc(openUrl) + '" target="_blank" rel="noopener">Mở / tải xuống</a></div>' +
      '<iframe src="' + esc(src) + '" title="' + esc(label) + '" loading="lazy" allow="autoplay" allowfullscreen></iframe>' +
      '<noscript><p><a href="' + esc(openUrl) + '" target="_blank" rel="noopener">Mở tài liệu PDF</a></p></noscript></div>';
  }

  /** Escape HTML để đưa vào thuộc tính srcdoc (cách ly hoàn toàn khỏi trang) */
  function escapeSrcdoc(html) {
    return String(html || '')
      .replace(/&/g, '&amp;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  /**
   * Nhúng HTML game/trang: lưu base64, khi xem tạo Blob URL → JS chạy được.
   */
  function utf8ToB64(str) {
    try {
      return btoa(unescape(encodeURIComponent(String(str || ''))));
    } catch (e) {
      return '';
    }
  }
  function b64ToUtf8(b64) {
    try {
      return decodeURIComponent(escape(atob(String(b64 || ''))));
    } catch (e) {
      try { return atob(String(b64 || '')); } catch (e2) { return ''; }
    }
  }

  function buildHtmlEmbed(name, html) {
    var label = name || 'file.html';
    var inner = String(html || '');
    if (!/<\s*html[\s>]/i.test(inner)) {
      var styles = '';
      var styleChunks = inner.match(/<style[\s\S]*?<\/style>/gi);
      if (styleChunks && styleChunks.length) {
        styles = styleChunks.join('\n');
        inner = inner.replace(/<style[\s\S]*?<\/style>/gi, '');
      }
      inner = '<!DOCTYPE html><html><head><meta charset="utf-8">' +
        '<meta name="viewport" content="width=device-width,initial-scale=1">' +
        '<style>html,body{margin:0;padding:0;font-family:system-ui,sans-serif}img,video,table{max-width:100%}</style>' +
        styles + '</head><body>' + inner + '</body></html>';
    }
    var b64 = utf8ToB64(inner);
    return '<div class="media-embed-wrap" data-name="' + esc(label) + '" data-html-b64="' + b64 + '">' +
      '<div class="media-embed-head">' +
      '<span>🌐 ' + esc(label) + '</span>' +
      '<span class="embed-actions">' +'<button type="button" class="btn-sm embed-tab-btn" title="Mở tab mới">↗ Open Tab</button> ' +'<button type="button" class="btn-sm embed-fs-btn" data-embed-fs title="Phóng to trong khung">⛶ Toàn màn hình</button>' +'</span>' +
      '</div>' +
      '<iframe class="media-embed-frame" title="' + esc(label) + '" ' +
      'sandbox="allow-scripts allow-same-origin allow-popups allow-forms allow-pointer-lock allow-fullscreen"></iframe></div>';
  }

  function activateHtmlEmbeds(root) {
    var scope = (root && root.querySelectorAll) ? root : document;
    var wraps = scope.querySelectorAll('.media-embed-wrap');
    Array.prototype.forEach.call(wraps, function (wrap) {
      var frame = wrap.querySelector('iframe.media-embed-frame');
      if (!frame || frame.dataset.activated === '1') return;
      var html = '';
      var b64 = wrap.getAttribute('data-html-b64') || '';
      if (b64) html = b64ToUtf8(b64);
      if (!html) {
        var srcEl = wrap.querySelector('.embed-html-src');
        if (srcEl) html = srcEl.textContent || srcEl.value || '';
      }
      if (!html && frame.getAttribute('srcdoc')) html = frame.getAttribute('srcdoc') || '';
      if (!html) return;
      try {
        var blob = new Blob([html], { type: 'text/html;charset=utf-8' });
        var url = URL.createObjectURL(blob);
        frame.onload = function () { try { URL.revokeObjectURL(url); } catch (e) {} };
        frame.removeAttribute('srcdoc');
        frame.src = url;
        frame.dataset.activated = '1';
      } catch (err) {
        frame.setAttribute('srcdoc', html);
        frame.dataset.activated = '1';
      }
    });
  }

  function preloadContentImages(root) {
    var scope = root || document;
    var imgs = (scope.querySelectorAll ? scope.querySelectorAll('img[src]') : []);
    Array.prototype.forEach.call(imgs, function (img) {
      var src = img.getAttribute('src');
      if (!src) return;
      img.setAttribute('loading', 'eager');
      img.setAttribute('decoding', 'async');
      // force decode
      try {
        if (img.decode) img.decode().catch(function () {});
      } catch (e) {}
      img.onerror = img.onerror || function () {
        if (img.parentNode && img.parentNode.classList) img.parentNode.classList.add('no-img');
        img.style.display = 'none';
      };
    });
    // Banner/hero background-image: gán lại để kích hoạt tải
    var bgs = scope.querySelectorAll ? scope.querySelectorAll('.hero-bg[style], .article-hero') : [];
    Array.prototype.forEach.call(bgs, function (n) {
      if (n.style && n.style.backgroundImage) {
        var bg = n.style.backgroundImage;
        n.style.backgroundImage = 'none';
        // reflow
        void n.offsetWidth;
        n.style.backgroundImage = bg;
      }
    });
  }


  function getEmbedHtml(wrap) {
    if (!wrap) return '';
    var html = '';
    var b64 = wrap.getAttribute('data-html-b64') || '';
    if (b64) {
      try { html = b64ToUtf8(b64); } catch (e) { html = ''; }
    }
    if (!html) {
      var srcFrame = wrap.querySelector('iframe.media-embed-frame');
      if (srcFrame && srcFrame.getAttribute('srcdoc')) html = srcFrame.getAttribute('srcdoc') || '';
    }
    return html;
  }

  function openEmbedTab(wrap) {
    var html = getEmbedHtml(wrap);
    if (!html) {
      toast('Không đọc được nội dung HTML.');
      return;
    }
    try {
      var blob = new Blob([html], { type: 'text/html;charset=utf-8' });
      var url = URL.createObjectURL(blob);
      var w = window.open(url, '_blank', 'noopener');
      if (!w) {
        toast('Trình duyệt chặn tab mới. Hãy cho phép popup.');
        URL.revokeObjectURL(url);
        return;
      }
      // Thu hồi URL sau khi tab kịp tải
      setTimeout(function () { try { URL.revokeObjectURL(url); } catch (e) {} }, 60000);
    } catch (err) {
      toast('Không mở được tab mới.');
    }
  }

  function bindEmbedFullscreen(root) {
    var scope = root || document;
    // Bài cũ chưa có nút → chèn Open Tab / Toàn màn hình vào head
    $$( '.media-embed-wrap', scope).forEach(function (wrap) {
      var head = wrap.querySelector('.media-embed-head');
      if (!head) return;
      if (!head.querySelector('.embed-tab-btn') && !head.querySelector('.embed-fs-btn')) {
        var span = document.createElement('span');
        span.className = 'embed-actions';
        span.innerHTML =
          '<button type="button" class="btn-sm embed-tab-btn" title="Mở tab mới">↗ Open Tab</button> ' +
          '<button type="button" class="btn-sm embed-fs-btn" title="Phóng to trong khung">⛶ Toàn màn hình</button>';
        head.appendChild(span);
      } else if (!head.querySelector('.embed-tab-btn') && head.querySelector('.embed-fs-btn')) {
        var fs = head.querySelector('.embed-fs-btn');
        var tab = document.createElement('button');
        tab.type = 'button';
        tab.className = 'btn-sm embed-tab-btn';
        tab.title = 'Mở tab mới';
        tab.textContent = '↗ Open Tab';
        fs.parentNode.insertBefore(tab, fs);
        if (tab.nextSibling) fs.parentNode.insertBefore(document.createTextNode(' '), fs);
      }
    });
    $$('.embed-fs-btn', scope).forEach(function (btn) {
      if (btn.dataset.bound === '1') return;
      btn.dataset.bound = '1';
      btn.onclick = function (e) {
        e.preventDefault();
        e.stopPropagation();
        var wrap = btn.closest('.media-embed-wrap');
        if (!wrap) return;
        openEmbedModal(wrap);
      };
    });
    $$('.embed-tab-btn', scope).forEach(function (btn) {
      if (btn.dataset.bound === '1') return;
      btn.dataset.bound = '1';
      btn.onclick = function (e) {
        e.preventDefault();
        e.stopPropagation();
        var wrap = btn.closest('.media-embed-wrap');
        if (!wrap) return;
        openEmbedTab(wrap);
      };
    });
  }

  function ensureEmbedModal() {
    var box = el('embedFsModal');
    if (box) return box;
    box = document.createElement('div');
    box.id = 'embedFsModal';
    box.className = 'embed-fs-modal hidden';
    box.innerHTML =
      '<div class="embed-fs-modal-bg" data-close="1"></div>' +
      '<div class="embed-fs-modal-panel" role="dialog" aria-modal="true">' +
      '<div class="embed-fs-modal-bar">' +
      '<span id="embedFsTitle">Nội dung HTML</span>' +
      '<span class="embed-actions">' +
      '<button type="button" class="btn-sm" id="embedFsOpenTab">↗ Open Tab</button> ' +
      '<button type="button" class="btn-sm" id="embedFsClose">⤓ Thu nhỏ</button>' +
      '</span>' +
      '</div>' +
      '<iframe class="embed-fs-modal-frame" id="embedFsFrame" sandbox="allow-scripts allow-same-origin allow-popups allow-forms allow-pointer-lock allow-fullscreen"></iframe>' +
      '</div>';
    document.body.appendChild(box);
    box.addEventListener('click', function (e) {
      if (e.target && e.target.getAttribute('data-close')) closeEmbedModal();
    });
    var c = el('embedFsClose');
    if (c) c.onclick = function () { closeEmbedModal(); };
    var ot = el('embedFsOpenTab');
    if (ot) {
      ot.onclick = function () {
        var html = box.getAttribute('data-html') || '';
        if (!html) {
          toast('Không đọc được nội dung HTML.');
          return;
        }
        try {
          var blob = new Blob([html], { type: 'text/html;charset=utf-8' });
          var url = URL.createObjectURL(blob);
          var w = window.open(url, '_blank', 'noopener');
          if (!w) {
            toast('Trình duyệt chặn tab mới. Hãy cho phép popup.');
            URL.revokeObjectURL(url);
            return;
          }
          setTimeout(function () { try { URL.revokeObjectURL(url); } catch (e) {} }, 60000);
        } catch (err) {
          toast('Không mở được tab mới.');
        }
      };
    }
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        closeEmbedModal();
        closeLightbox();
      }
    });
    return box;
  }

  function openEmbedModal(wrap) {
    var box = ensureEmbedModal();
    var title = wrap.getAttribute('data-name') || 'Nội dung HTML';
    var titleEl = el('embedFsTitle');
    if (titleEl) titleEl.textContent = title;
    var dst = el('embedFsFrame');
    if (!dst) return;
    try { if (dst.src && dst.src.indexOf('blob:') === 0) URL.revokeObjectURL(dst.src); } catch (e0) {}
    dst.removeAttribute('src');
    dst.removeAttribute('srcdoc');
    var html = getEmbedHtml(wrap);
    box.setAttribute('data-html', html || '');
    if (html) {
      try {
        var blob = new Blob([html], { type: 'text/html;charset=utf-8' });
        var url = URL.createObjectURL(blob);
        dst.onload = function () { try { URL.revokeObjectURL(url); } catch (e2) {} };
        dst.src = url;
      } catch (err) {
        dst.setAttribute('srcdoc', html);
      }
    }
    box.classList.remove('hidden');
    try { document.body.style.overflow = 'hidden'; } catch (e) {}
  }

  function closeEmbedModal() {
    var box = el('embedFsModal');
    if (!box || box.classList.contains('hidden')) return;
    box.classList.add('hidden');
    var dst = el('embedFsFrame');
    if (dst) {
      try { if (dst.src && dst.src.indexOf('blob:') === 0) URL.revokeObjectURL(dst.src); } catch (e) {}
      dst.removeAttribute('src');
      dst.removeAttribute('srcdoc');
    }
    try { document.body.style.overflow = ''; } catch (e) {}
  }

  /** Lightbox xem ảnh — khung nổi giữa trang */
  function ensureLightbox() {
    var box = el('imgLightbox');
    if (box) return box;
    box = document.createElement('div');
    box.id = 'imgLightbox';
    box.className = 'img-lightbox hidden';
    box.innerHTML =
      '<div class="img-lightbox-bg" data-close="1"></div>' +
      '<div class="img-lightbox-panel" role="dialog" aria-modal="true">' +
      '<button type="button" class="img-lightbox-x" data-close="1" aria-label="Đóng">×</button>' +
      '<img class="img-lightbox-img" alt="Xem ảnh">' +
      '</div>';
    document.body.appendChild(box);
    box.addEventListener('click', function (e) {
      if (e.target && e.target.getAttribute('data-close')) closeLightbox();
    });
    return box;
  }
  function openLightbox(src) {
    if (!src) return;
    var box = ensureLightbox();
    var img = box.querySelector('.img-lightbox-img');
    if (img) {
      img.alt = 'Ảnh phóng to';
      img.src = src;
    }
    box.classList.remove('hidden');
    try { document.body.style.overflow = 'hidden'; } catch (e) {}
  }
  function closeLightbox() {
    var box = el('imgLightbox');
    if (!box || box.classList.contains('hidden')) return;
    box.classList.add('hidden');
    var img = box.querySelector('.img-lightbox-img');
    if (img) img.removeAttribute('src');
    try { document.body.style.overflow = ''; } catch (e) {}
  }
  function bindGalleryLightbox(root) {
    var scope = root || document;
    $$('.gallery-item img, .article-gallery img, .article-hero img, .media-img img', scope).forEach(function (img) {
      if (img.dataset.lb === '1') return;
      img.dataset.lb = '1';
      img.style.cursor = 'zoom-in';
      img.addEventListener('click', function (e) {
        e.preventDefault();
        e.stopPropagation();
        var src = img.currentSrc || img.getAttribute('src') || img.src;
        openLightbox(src);
      });
    });
    // Cả ô gallery
    $$('.gallery-item', scope).forEach(function (item) {
      if (item.dataset.lb === '1') return;
      item.dataset.lb = '1';
      item.addEventListener('click', function (e) {
        var img = item.querySelector('img');
        if (!img) return;
        e.preventDefault();
        e.stopPropagation();
        openLightbox(img.currentSrc || img.src);
      });
    });
  }

  function postCard(p) {
    // Ảnh minh họa: link ảnh, hoặc trang đầu PDF (Drive thumbnail)
    var thumbSrc = resolvePostThumb(p);
    var cat = p.category || 'Thông báo';
    var thumb;
    if (thumbSrc) {
      // Có ảnh: icon chờ trong lúc load; onerror → icon ảnh trống
      thumb = '<div class="post-thumb is-loading">' + imgTag(thumbSrc) +
        '<div class="post-thumb-wait" aria-hidden="true"><span class="post-thumb-spinner"></span></div></div>';
    } else {
      thumb = '<div class="post-thumb no-img" aria-hidden="true"><span class="post-thumb-ico">🖼️</span></div>';
    }
    var shareBtn = '<button type="button" class="post-share-btn" data-share="' + esc(p.postId) + '" title="Chia sẻ bài viết" aria-label="Chia sẻ">' +
      '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M18 16.08c-.76 0-1.44.3-1.96.77L8.91 12.7c.05-.23.09-.46.09-.7s-.04-.47-.09-.7l7.05-4.11c.54.5 1.25.81 2.04.81 1.66 0 3-1.34 3-3s-1.34-3-3-3-3 1.34-3 3c0 .24.04.47.09.7L8.04 9.81C7.5 9.31 6.79 9 6 9c-1.66 0-3 1.34-3 3s1.34 3 3 3c.79 0 1.5-.31 2.04-.81l7.12 4.16c-.05.21-.08.43-.08.65 0 1.61 1.31 2.92 2.92 2.92s2.92-1.31 2.92-2.92-1.31-2.92-2.92-2.92z"/></svg></button>';
    return '<article class="post" data-post="' + esc(p.postId) + '">' + shareBtn + thumb +
      '<div class="post-body">' +
      '<span class="tag">' + esc(cat) + '</span>' +
      '<h3>' + esc(p.title) + '</h3><p>' + esc(p.summary || '') + '</p></div></article>';
  }

  function bindPostClicks(root) {
    var scope = root ? $(root) : document;
    if (!scope) return;
    $$('[data-share]', scope).forEach(function (btn) {
      btn.onclick = function (ev) {
        if (ev) { ev.preventDefault(); ev.stopPropagation(); }
        var id = btn.getAttribute('data-share');
        if (id) copyPostLink(id);
      };
    });
    $$('[data-post]', scope).forEach(function (node) {
      node.onclick = function (ev) {
        if (ev) {
          // Bấm nút ⋯ thì không mở bài
          if (ev.target && ev.target.closest && ev.target.closest('[data-share]')) return;
          ev.preventDefault();
          ev.stopPropagation();
        }
        var id = node.getAttribute('data-post');
        if (id) openPublicPost(id);
      };
    });
  }

  /* ===== PUBLIC ===== */

  function renderMaintenanceScreen(cfg) {
    cfg = cfg || state.config || {};
    var msg = String(cfg.maintenanceMessage || '').trim();
    var school = cfg.schoolName || 'Cổng thông tin trường học';
    hide('#workApp');
    show('#publicApp');
    // Ẩn nội dung public thông thường
    var main = document.getElementById('publicMain');
    var foot = document.querySelector('#publicApp .foot');
    var visit = document.getElementById('visitBar');
    var ph = document.querySelector('#publicApp .ph');
    if (ph) ph.classList.add('hidden');
    if (foot) foot.classList.add('hidden');
    if (visit) visit.classList.add('hidden');
    if (main) {
      main.className = '';
      main.innerHTML =
        '<div class="maint-screen">' +
        '<div class="maint-card">' +
        '<div class="maint-ico" aria-hidden="true">🛠️</div>' +
        '<h1>Hệ thống đang bảo trì</h1>' +
        '<p class="maint-lead">Vui lòng quay lại sau. Xin cảm ơn sự thông cảm của quý thầy cô và phụ huynh.</p>' +
        (msg ? ('<p class="maint-msg">' + esc(msg).replace(/\r?\n/g, '<br>') + '</p>') : '') +
        '<p class="maint-note">' + esc(school) + '</p>' +
        '</div></div>';
    }
    document.title = 'Bảo trì — ' + school;
  }

  function clearMaintenanceChrome() {
    var ph = document.querySelector('#publicApp .ph');
    var foot = document.querySelector('#publicApp .foot');
    var visit = document.getElementById('visitBar');
    var main = document.getElementById('publicMain');
    if (ph) ph.classList.remove('hidden');
    if (foot) foot.classList.remove('hidden');
    if (visit) visit.classList.remove('hidden');
    if (main) main.className = 'wrap main';
  }

  function showPublic() {
    state.mode = 'public';
    show('#publicApp'); hide('#workApp');
    // Giữ phiên đăng nhập
    if (!state.token) state.token = sessionStorage.getItem('school_token') || '';
    updatePublicAuthButton();

    // Nếu đã có dữ liệu trong memory → hiện ngay, không chờ API
    if (state.posts && state.posts.length) {
      if (isMaintenance(state.config)) {
        renderMaintenanceScreen(state.config);
      } else {
        clearMaintenanceChrome();
        paintPublicShell();
        if (!state.viewingPostId) {
          var deepId0 = readDeepPostId();
          if (deepId0) openPublicPost(deepId0);
          else renderPublicHome();
        }
      }
    }

    // Chỉ gọi API khi chưa có dữ liệu; có rồi thì giữ nguyên (tránh đè bài đang xem)
    if (state.posts && state.posts.length) {
      return;
    }
    api('publicBootstrap', {}).then(function (d) {
      if (state.mode !== 'public') return;
      state.config = d.config || state.config;
      if (isMaintenance(state.config)) {
        state.menus = [];
        state.apps = [];
        state.categories = [];
        state.posts = [];
        renderMaintenanceScreen(state.config);
        return;
      }
      clearMaintenanceChrome();
      state.menus = d.menus || state.menus;
      state.apps = d.apps || state.apps;
      state.categories = d.categories || state.categories;
      state.posts = d.posts || [];
      savePublicCache({ config: state.config, menus: state.menus, apps: state.apps, posts: state.posts, categories: state.categories });
      paintPublicShell();
      if (state.viewingPostId) return;
      var deepId = readDeepPostId();
      if (deepId) {
        openPublicPost(deepId);
        return;
      }
      renderPublicHome();
    }).catch(function () {
      if (isMaintenance(state.config)) {
        renderMaintenanceScreen(state.config);
        return;
      }
      clearMaintenanceChrome();
      paintPublicShell();
      if (state.viewingPostId) return;
      renderPublicHome();
    });
  }

  function digitsOnly(s) {
    return String(s || '').replace(/\D/g, '');
  }

  function normalizePhoneDigits(s) {
    var d = digitsOnly(s);
    if (!d) return '';
    // 0xxxxxxxxx -> 84xxxxxxxxx (VN) cho Zalo
    if (d.length === 10 && d.charAt(0) === '0') d = '84' + d.slice(1);
    return d;
  }

  function paintFooterExtras(cfg) {
    cfg = cfg || {};
    var phone = String(cfg.phone || cfg.hotline || '').trim();
    var zalo = String(cfg.zalo || cfg.zaloPhone || cfg.zaloUrl || phone || '').trim();
    var fb = String(cfg.messenger || cfg.facebook || cfg.facebookUrl || cfg.meta || cfg.fanpage || '').trim();
    // Google Maps dùng tọa độ do quản trị viên nhập, không suy ra từ địa chỉ.
    var mapLat = String(cfg.mapLat || '').trim();
    var mapLng = String(cfg.mapLng || '').trim();
    var latNum = Number(mapLat);
    var lngNum = Number(mapLng);
    var hasMapCoords = mapLat !== '' && mapLng !== '' && isFinite(latNum) && isFinite(lngNum) && latNum >= -90 && latNum <= 90 && lngNum >= -180 && lngNum <= 180;

    var icoCall = document.getElementById('icoCall');
    var icoZalo = document.getElementById('icoZalo');
    var icoMeta = document.getElementById('icoMeta');
    var mapWrap = document.getElementById('fMapWrap');
    var mapFrame = document.getElementById('fMap');

    if (icoCall) {
      if (phone) {
        icoCall.href = 'tel:' + digitsOnly(phone);
        icoCall.classList.remove('hidden');
      } else {
        icoCall.classList.add('hidden');
      }
    }
    function showZaloNumber(displayNum, digits) {
      if (!icoZalo) return;
      icoZalo.classList.remove('hidden');
      icoZalo.href = 'javascript:void(0)';
      icoZalo.removeAttribute('target');
      icoZalo.title = 'Zalo: ' + displayNum;
      icoZalo.onclick = function (ev) {
        if (ev) { ev.preventDefault(); ev.stopPropagation(); }
        try { if (navigator.clipboard && digits) navigator.clipboard.writeText(digits); } catch (e) {}
        if (typeof toast === 'function') toast('Zalo: ' + displayNum);
        else alert('Zalo: ' + displayNum);
        return false;
      };
    }
    function hideZaloNumber() {
      if (icoZalo) {
        icoZalo.classList.add('hidden');
        icoZalo.onclick = null;
      }
    }
    if (icoZalo) {
      var zaloDigits = normalizePhoneDigits(zalo || phone);
      if (zaloDigits) {
        // Hiển thị dạng 0xxx cho dễ đọc
        var display = zaloDigits;
        if (display.indexOf('84') === 0 && display.length >= 11) display = '0' + display.slice(2);
        showZaloNumber(display, zaloDigits);
      } else {
        hideZaloNumber();
      }
    }
    if (icoMeta) {
      icoMeta.title = 'Messenger';
      icoMeta.setAttribute('aria-label', 'Messenger');
      icoMeta.classList.remove('hidden');
      if (fb) {
        if (!/^https?:\/\//i.test(fb)) fb = 'https://' + fb.replace(/^\/+/, '');
        // Đưa về messenger nếu là link facebook page
        var messUrl = fb;
        if (/facebook\.com\//i.test(fb) && !/messenger\.com|m\.me\//i.test(fb)) {
          messUrl = fb.replace(/https?:\/\/(www\.)?facebook\.com\//i, 'https://m.me/').replace(/\/$/, '');
        }
        icoMeta.href = messUrl;
        icoMeta.target = '_blank';
        icoMeta.rel = 'noopener';
        icoMeta.onclick = null;
      } else {
        icoMeta.href = 'javascript:void(0)';
        icoMeta.removeAttribute('target');
        icoMeta.onclick = function (ev) {
          if (ev) { ev.preventDefault(); ev.stopPropagation(); }
          if (typeof toast === 'function') toast('Chưa cấu hình link Messenger / Facebook trong Cấu hình cổng');
          else alert('Chưa cấu hình link Messenger / Facebook');
          return false;
        };
      }
    }

    if (mapWrap && mapFrame) {
      if (hasMapCoords) {
        var q = encodeURIComponent(latNum + ',' + lngNum);
        mapFrame.src = 'https://maps.google.com/maps?q=' + q + '&z=16&output=embed';
        mapWrap.classList.remove('hidden');
      } else {
        mapFrame.removeAttribute('src');
        mapWrap.classList.add('hidden');
      }
    }

    // Fallback: lấy số từ dòng liên hệ nếu config rỗng
    if (icoZalo && icoZalo.classList.contains('hidden')) {
      var contactEl = document.getElementById('fContact');
      var contactTxt = contactEl ? (contactEl.textContent || '') : '';
      var m = contactTxt.match(/(?:\+?84|0)\d[\d.\s-]{7,}/);
      if (m) {
        var zd = normalizePhoneDigits(m[0]);
        if (zd) {
          var disp = zd.indexOf('84') === 0 && zd.length >= 11 ? ('0' + zd.slice(2)) : zd;
          showZaloNumber(disp, zd);
        }
      }
    }
    if (icoCall && icoCall.classList.contains('hidden')) {
      var contactEl2 = document.getElementById('fContact');
      var contactTxt2 = contactEl2 ? (contactEl2.textContent || '') : '';
      var m2 = contactTxt2.match(/(?:\+?84|0)\d[\d.\s-]{7,}/);
      if (m2) {
        icoCall.href = 'tel:' + digitsOnly(m2[0]);
        icoCall.classList.remove('hidden');
      }
    }
  }

  var _visitTracked = false;
  function trackVisit() {
    var elCount = document.getElementById('visitCount');
    if (!elCount) return;

    function setCount(n) {
      var num = Number(n);
      if (!isFinite(num) || num < 0) return; // không ghi đè bằng số xấu
      elCount.textContent = num.toLocaleString('vi-VN');
      try { localStorage.setItem('pbm_visit_total', String(num)); } catch (e) {}
    }

    // Hiện ngay số đã biết (config / localStorage) — tránh nhảy về 1
    var known = Number(state.config && state.config.visitCount);
    if (!isFinite(known) || known <= 0) {
      try { known = parseInt(localStorage.getItem('pbm_visit_total') || '0', 10) || 0; } catch (e) { known = 0; }
    }
    if (known > 0) setCount(known);

    if (_visitTracked) return;
    _visitTracked = true;

    api('publicVisit', {}).then(function (d) {
      if (d && (d.count != null || d.visits != null)) {
        var c = Number(d.count != null ? d.count : d.visits);
        if (isFinite(c) && c > 0) setCount(c);
      }
    }).catch(function () {
      // Giữ số đang hiện, không set = 1
    });
  }

  function updatePublicAuthButton() {
    var btn = el('btnLogin');
    if (!btn) return;
    var token = state.token || sessionStorage.getItem('school_token') || '';
    if (token) state.token = token;

    function goWork() {
      // Đã có phiên trong memory → vào workspace NGAY, refresh ngầm
      if (state.token && state.user) {
        showWork();
        api('bootstrap').then(function (d) {
          apply(d, true);
          updatePublicAuthButton();
          if (state.mode === 'work') showWork();
        }).catch(function () {});
        return;
      }
      api('bootstrap').then(function (d) {
        apply(d, true);
        updatePublicAuthButton();
        showWork();
      }).catch(function () {
        sessionStorage.removeItem('school_token');
        state.token = '';
        state.user = null;
        state.isAdmin = false;
        updatePublicAuthButton();
        openLogin();
      });
    }

    if (token && state.user) {
      btn.textContent = state.user.fullName || state.user.username || 'Tài khoản';
      btn.title = 'Vào trang làm việc';
      btn.onclick = function (e) { if (e) e.preventDefault(); goWork(); };
    } else if (token) {
      btn.textContent = 'Tài khoản';
      btn.title = 'Vào trang làm việc';
      btn.onclick = function (e) { if (e) e.preventDefault(); goWork(); };
      // Khôi phục thông tin user ngầm
      api('bootstrap').then(function (d) {
        apply(d, true);
        updatePublicAuthButton();
      }).catch(function () {
        sessionStorage.removeItem('school_token');
        state.token = ''; state.user = null; state.isAdmin = false;
        updatePublicAuthButton();
      });
    } else {
      btn.textContent = 'Đăng nhập';
      btn.title = 'Đăng nhập';
      btn.onclick = function (e) { if (e) e.preventDefault(); openLogin(); };
    }
  }

  function paintPublicShell() {
    var cfg = state.config || {};
    var name = cfg.schoolName || 'Cổng thông tin trường học';
    document.title = name;
    setText('#pubSchool', name);
    setText('#pubSubtitle', cfg.headerSubtitle || 'Thông tin công khai');
    setText('#fName', name);
    setText('#fSystemTitle', cfg.footerSystemTitle || 'Hệ thống');
    setText('#fSystemText', cfg.footerSystemText || 'Cổng thông tin · Nội bộ nhà trường');
    setText('#fAddr', cfg.address || 'Địa chỉ đơn vị');
    setText('#fContact', [cfg.phone && ('ĐT: ' + cfg.phone), cfg.email].filter(Boolean).join(' · ') || '—');
    applyLogo();
    paintFooterExtras(cfg);
    trackVisit();
    updatePublicAuthButton();

    // Logo click = trang chủ; nav hỗ trợ menu cấp 2–3
    var all = homeMenus();
    function kids(pid) {
      return all.filter(function (m) { return String(m.parentId || '') === String(pid || ''); });
    }
    function navItem(m) {
      var sub = kids(m.menuId);
      if (!sub.length) {
        return '<button type="button" class="nav-item" data-home="' + esc(m.menuId) + '">' +
          '<span class="nav-ico">' + icon(m.icon) + '</span>' +
          '<span class="nav-label">' + esc(m.title) + '</span></button>';
      }
      return '<div class="nav-drop">' +
        '<button type="button" class="nav-item nav-drop-btn" data-home="' + esc(m.menuId) + '" aria-haspopup="true">' +
        '<span class="nav-ico">' + icon(m.icon) + '</span>' +
        '<span class="nav-label">' + esc(m.title) + '</span>' +
        '<span class="nav-chev" aria-hidden="true"></span></button>' +
        '<div class="nav-drop-menu" role="menu">' + sub.map(function (c) {
          var sub2 = kids(c.menuId);
          if (!sub2.length) {
            return '<button type="button" class="nav-sub" data-home="' + esc(c.menuId) + '" role="menuitem">' +
              '<span class="nav-sub-dot"></span><span class="nav-label">' + esc(c.title) + '</span></button>';
          }
          return '<div class="nav-drop nested">' +
            '<button type="button" class="nav-sub nav-drop-btn" data-home="' + esc(c.menuId) + '" aria-haspopup="true">' +
            '<span class="nav-sub-dot"></span><span class="nav-label">' + esc(c.title) + '</span>' +
            '<span class="nav-chev side" aria-hidden="true"></span></button>' +
            '<div class="nav-drop-menu" role="menu">' + sub2.map(function (g) {
              return '<button type="button" class="nav-sub" data-home="' + esc(g.menuId) + '" role="menuitem">' +
                '<span class="nav-sub-dot"></span><span class="nav-label">' + esc(g.title) + '</span></button>';
            }).join('') + '</div></div>';
        }).join('') + '</div></div>';
    }
    var roots = kids('');
    var html = roots.map(navItem).join('');
    setHtml('#homeNav', html || '');
    setHtml('#homeMnav', html || '');
    $$('#homeNav [data-home], #homeMnav [data-home]').forEach(function (b) {
      b.onclick = function (e) {
        var drop = b.closest('.nav-drop');
        var isMobile = window.matchMedia('(max-width: 900px)').matches;
        // Mobile / touch: menu cha chỉ xổ con, không nhảy trang ngay
        if (drop && b.classList.contains('nav-drop-btn') && (isMobile || e.detail === 0)) {
          e.preventDefault();
          e.stopPropagation();
          var open = drop.classList.contains('open');
          // đóng anh em cùng cấp
          var parent = drop.parentNode;
          if (parent) {
            $$('.nav-drop.open', parent).forEach(function (d) {
              if (d !== drop) d.classList.remove('open');
            });
          }
          if (!open) drop.classList.add('open');
          else drop.classList.remove('open');
          return;
        }
        if (drop && b.classList.contains('nav-drop-btn') && !isMobile) {
          // Desktop: bấm title cha vẫn vào mục cha
        }
        hide('#homeMnav');
        navHome(b.getAttribute('data-home'));
      };
    });
  }

  function navHome(id) {
    var m = state.menus.find(function (x) { return x.menuId === id; });
    if (!m) return renderPublicHome();
    if (m.url && /^https?:/i.test(m.url)) {
      window.open(m.url, m.openMode === 'SAME' ? '_self' : '_blank', 'noopener');
      return;
    }
    // Nội dung theo danh mục = tên menu, có phân trang
    renderMenuPosts(m.title, 1);
  }

  /** Bài theo menu: giới hạn menuPostLimit (mặc định 8), tìm kiếm và phân trang. */
  function renderMenuPosts(menuTitle, page, keyword) {
    // Giữ khoảng trắng khi đang gõ; chỉ trim khi lọc kết quả
    keyword = String(keyword || '');
    var keywordFilter = keyword.trim();
    page = Number(page) || 1;
    state.viewingPostId = null;
    state.publicView = { type: 'menu', title: String(menuTitle || ''), page: page, keyword: keyword };
    var allList = postsByCategory(menuTitle);
    var normalizedKeyword = keywordFilter.toLocaleLowerCase('vi');
    function searchableText(post) {
      var raw = [post.title || '', post.summary || '', post.contentHtml || '', post.content || ''].join(' ');
      var box = document.createElement('div');
      box.innerHTML = raw;
      return String(box.textContent || box.innerText || raw)
        .replace(/\s+/g, ' ').toLocaleLowerCase('vi');
    }
    var list = normalizedKeyword
      ? allList.filter(function (post) { return searchableText(post).indexOf(normalizedKeyword) >= 0; })
      : allList;
    var per = cfgNum('menuPostLimit', 8);
    if (!per || per < 1) per = 8;
    page = Math.max(1, Number(page) || 1);
    var total = list.length;
    var pages = Math.max(1, Math.ceil(total / per));
    if (page > pages) page = pages;
    var start = (page - 1) * per;
    var slice = list.slice(start, start + per);

    var body;
    if (!total) {
      body = '<div class="empty">' + (keyword
        ? 'Không tìm thấy bài viết phù hợp với từ khóa “' + esc(keyword) + '” trong mục này.'
        : 'Chưa có bài trong mục “' + esc(menuTitle) + '”. Admin hãy đăng bài và chọn đúng danh mục.') + '</div>';
    } else {
      body = '<div class="post-grid">' + slice.map(postCard).join('') + '</div>';
      if (pages > 1) {
        var nums = '';
        for (var i = 1; i <= pages; i++) {
          nums += '<button type="button" class="page-btn' + (i === page ? ' active' : '') + '" data-page="' + i + '">' + i + '</button>';
        }
        body +=
          '<div class="pager" role="navigation" aria-label="Phân trang">' +
          '<span class="pager-info">Trang ' + page + '/' + pages + ' · ' + total + ' bài' + (keyword ? ' phù hợp' : '') + '</span>' +
          '<div class="pager-nums">' + nums + '</div></div>';
      } else {
        body += '<p class="dim pager-info-solo">' + total + ' bài' + (keyword ? ' phù hợp' : '') + '</p>';
      }
    }

    setHtml('#publicMain',
      '<div class="page-head"><button type="button" class="btn btn-outline btn-sm" id="backHome">← Trang chủ</button>' +
      '<h1>' + esc(menuTitle) + '</h1></div>' +
      '<section class="menu-search-panel" aria-label="Tìm kiếm bài viết">' +
      '<div class="menu-search-heading"><span class="menu-search-kicker">KHÁM PHÁ NỘI DUNG</span>' +
      '<span class="menu-search-caption">Tìm nhanh bài viết trong chuyên mục này</span></div>' +
      '<div class="menu-post-search">' +
      '<span class="menu-post-search-icon" aria-hidden="true"></span>' +
      '<input type="search" id="menuPostSearch" value="' + esc(keyword) + '" placeholder="Nhập tên bài viết hoặc từ khóa..." aria-label="Tìm kiếm bài viết trong mục ' + esc(menuTitle) + '" autocomplete="off">' +
      (keyword ? '<button type="button" id="clearMenuPostSearch" aria-label="Xóa từ khóa" title="Xóa tìm kiếm">×</button>' : '') +
      '</div></section>' + body);
    var bh = el('backHome');
    if (bh) bh.onclick = renderPublicHome;
    var searchInput = el('menuPostSearch');
    if (searchInput) {
      searchInput.oninput = function () {
        var value = searchInput.value;
        var cursor = searchInput.selectionStart;
        renderMenuPosts(menuTitle, 1, value);
        var nextInput = el('menuPostSearch');
        if (nextInput) {
          nextInput.focus();
          try { nextInput.setSelectionRange(cursor, cursor); } catch (e) {}
        }
      };
    }
    var clearSearch = el('clearMenuPostSearch');
    if (clearSearch) clearSearch.onclick = function () { renderMenuPosts(menuTitle, 1, ''); };
    bindPostClicks('#publicMain');
    $$('#publicMain .page-btn').forEach(function (btn) {
      btn.onclick = function () {
        var p = Number(btn.getAttribute('data-page')) || 1;
        renderMenuPosts(menuTitle, p, keyword);
        try { window.scrollTo({ top: 0, behavior: 'smooth' }); } catch (e) { window.scrollTo(0, 0); }
      };
    });
  }

  function renderPublicHome() {
    state.viewingPostId = null;
    state.publicView = { type: 'home' };
    var cfg = state.config || {};
    // Chỉ bài đã xuất bản (tránh nhầm bản nháp khi admin vừa bootstrap)
    var posts = (state.posts || []).filter(function (p) {
      var st = String(p.status || 'PUBLISHED').toUpperCase();
      return st === 'PUBLISHED' || st === '';
    });
    // Tin mới nhất: theo menu admin chọn (config.homeNewsMenus)
    function normalizeHomeCategory(value) {
      return String(value || '').toLowerCase()
        .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
        .replace(/đ/g, 'd').replace(/[^a-z0-9]+/g, ' ').trim();
    }
    function parseHomeNewsMenus(raw) {
      var s = String(raw || '').trim();
      if (!s) return [];
      try {
        if (s.charAt(0) === '[') {
          var arr = JSON.parse(s);
          if (Array.isArray(arr)) return arr.map(function (x) { return String(x || '').trim(); }).filter(Boolean);
        }
      } catch (e) {}
      return s.split(/\|\||\n|;/).map(function (x) { return String(x || '').trim(); }).filter(Boolean);
    }
    var selectedMenus = parseHomeNewsMenus(cfg.homeNewsMenus);
    if (!selectedMenus.length) selectedMenus = ['Tin tức', 'Thông báo', 'Hoạt động'];
    var allowedNorm = {};
    selectedMenus.forEach(function (t) {
      var n = normalizeHomeCategory(t);
      if (n) allowedNorm[n] = true;
    });
    var news = posts.filter(function (p) {
      return !!allowedNorm[normalizeHomeCategory(p.category)];
    });
    var notices = posts.filter(function (p) {
      return normalizeHomeCategory(p.category) === 'thong bao';
    });

    var maxApps = cfgNum('homeAppsLimit', 12);
    var maxGal = cfgNum('galleryCount', 4);
    var maxNews = cfgNum('homeNewsLimit', 6);
    var maxNotice = cfgNum('homeNoticeLimit', 5);

    var gallery = [];
    for (var gi = 1; gi <= 12; gi++) {
      if (cfg['gallery' + gi]) gallery.push(cfg['gallery' + gi]);
    }
    gallery = gallery.slice(0, maxGal);
    if (!gallery.length && cfg.bannerUrl) gallery = [cfg.bannerUrl];

    var appsShow = (state.apps || []).slice(0, maxApps);
    var appHtml = appsShow.length
      ? appsShow.map(function (a) {
          return '<a class="card hover-lift" href="' + esc(a.url) + '" target="_blank" rel="noopener">' +
            appIconHtml(a) +
            '<span><b>' + esc(a.title) + '</b><small>' + esc(a.category || 'Ứng dụng') + '</small></span></a>';
        }).join('')
      : '';

    // Giới hạn theo cấu hình admin (Cấu hình & ảnh → Số tin mới nhất / Số thông báo)
    news = news.slice(0, maxNews);
    notices = notices.slice(0, maxNotice);

    var galleryHtml = gallery.length
      ? '<section class="sec"><div class="sec-h"><h2>Hình ảnh nhà trường</h2></div>' +
        '<div class="gallery">' + gallery.map(function (src) {
          src = String(src || '').trim();
          if (!src) return '';
          var isDrive = /drive\.google|googleusercontent|docs\.google|thumbnail\?id=/i.test(src) || !!extractDriveId(src);
          var imgSrc = isDrive ? publicImgSrc(src) : src;
          var refAttr = isDrive ? ' referrerpolicy="no-referrer"' : '';
          return '<div class="gallery-item hover-zoom" role="button" tabindex="0" title="Bấm để phóng to"><img src="' + esc(imgSrc) + '" alt="Hình ảnh nhà trường" loading="lazy" decoding="async"' + refAttr + ' onerror="this.parentNode.classList.add(\'no-img\')"></div>';
        }).join('') + '</div></section>'
      : '';

    var newsHtml = news.length
      ? '<div class="post-grid">' + news.map(postCard).join('') + '</div>'
      : '<div class="empty">Chưa có tin mới.</div>';

    var noticeHtml = notices.length
      ? '<ul class="notice-list">' + notices.map(function (p) {
          return '<li data-post="' + esc(p.postId) + '"><span class="tag">' + esc(p.category || 'Thông báo') + '</span> ' +
            '<b>' + esc(p.title) + '</b><span class="dim"> — ' + esc(p.summary || '') + '</span>' +
            '<button type="button" class="post-share-btn" data-share="' + esc(p.postId) + '" title="Chia sẻ" aria-label="Chia sẻ"><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M18 16.08c-.76 0-1.44.3-1.96.77L8.91 12.7c.05-.23.09-.46.09-.7s-.04-.47-.09-.7l7.05-4.11c.54.5 1.25.81 2.04.81 1.66 0 3-1.34 3-3s-1.34-3-3-3-3 1.34-3 3c0 .24.04.47.09.7L8.04 9.81C7.5 9.31 6.79 9 6 9c-1.66 0-3 1.34-3 3s1.34 3 3 3c.79 0 1.5-.31 2.04-.81l7.12 4.16c-.05.21-.08.43-.08.65 0 1.61 1.31 2.92 2.92 2.92s2.92-1.31 2.92-2.92-1.31-2.92-2.92-2.92z"/></svg></button></li>';
        }).join('') + '</ul>'
      : '<div class="empty">Chưa có thông báo.</div>';

    var intro = cfg.introHtml || cfg.welcomeText || 'Không gian thông tin và tiện ích làm việc dành cho cán bộ, giáo viên, nhân viên và cộng đồng.';

    var parts = [];
    parts.push(
      '<section class="hero">' +
      (cfg.bannerUrl ? '<div class="hero-bg" style="background-image:url(' + esc(publicImgSrc(cfg.bannerUrl)) + ')"></div>' : '') +
      '<div class="hero-content">' +
      '<div class="badge">Cổng thông tin công khai</div>' +
      '<h1>' + esc(cfg.welcomeTitle || cfg.schoolName || 'Cổng thông tin trường học') + '</h1>' +
      '<p>' + esc(cfg.welcomeText || intro) + '</p>' +
      '<div class="hero-actions">' +
      '<a class="btn btn-outline lg" href="#sec-news">Xem tin tức</a></div></div></section>'
    );

    // Các mục nội dung được sắp xếp theo số thứ tự do quản trị viên cấu hình.
    var homeSections = [];
    function addHomeSection(key, html) {
      var orderValue = Number(cfg['homeOrder' + key.charAt(0).toUpperCase() + key.slice(1)]);
      homeSections.push({ key: key, order: orderValue > 0 ? orderValue : ({
        intro: 1, apps: 2, gallery: 3, news: 4, notice: 5, contact: 6
      })[key], html: html });
    }
    if (cfgOn('showIntro', true)) {
      addHomeSection('intro',
        '<section class="sec" id="sec-intro"><div class="sec-h"><h2>Giới thiệu</h2></div>' +
        '<div class="panel intro-box"><p>' + esc(intro).replace(/\r?\n/g, '<br>') + '</p>' +
        (cfg.address || cfg.phone || cfg.email
          ? '<p class="dim" style="margin-top:12px">' +
            [cfg.address, cfg.phone && ('ĐT: ' + cfg.phone), cfg.email].filter(Boolean).join(' · ') + '</p>'
          : '') +
        '</div></section>'
      );
    }
    if (cfgOn('showApps', true) && appHtml) {
      addHomeSection('apps',
        '<section class="sec"><div class="sec-h"><h2>Ứng dụng thường dùng</h2></div><div class="grid">' + appHtml + '</div></section>'
      );
    }
    if (cfgOn('showGallery', true) && galleryHtml) addHomeSection('gallery', galleryHtml);
    if (cfgOn('showNews', true)) {
      addHomeSection('news',
        '<section class="sec" id="sec-news"><div class="sec-h"><h2>Tin mới nhất</h2></div>' + newsHtml + '</section>'
      );
    }
    if (cfgOn('showNotice', true)) {
      addHomeSection('notice',
        '<section class="sec" id="sec-notice"><div class="sec-h"><h2>Thông báo</h2></div>' +
        '<div class="panel">' + noticeHtml + '</div></section>'
      );
    }
    if (cfgOn('showContact', true)) {
      addHomeSection('contact',
        '<section class="sec" id="sec-contact"><div class="sec-h"><h2>Liên hệ</h2></div>' +
        '<div class="panel contact-grid">' +
        '<div><b>Đơn vị</b><p class="dim">' + esc(cfg.schoolName || '—') + '</p></div>' +
        '<div><b>Địa chỉ</b><p class="dim">' + esc(cfg.address || '—') + '</p></div>' +
        '<div><b>Điện thoại</b><p class="dim">' + esc(cfg.phone || '—') + '</p></div>' +
        '<div><b>Email</b><p class="dim">' + esc(cfg.email || '—') + '</p></div>' +
        '</div></section>'
      );
    }
    homeSections.sort(function (a, b) {
      return a.order - b.order || ['intro','apps','gallery','news','notice','contact'].indexOf(a.key) -
        ['intro','apps','gallery','news','notice','contact'].indexOf(b.key);
    });
    homeSections.forEach(function (section) { parts.push(section.html); });

    setHtml('#publicMain', parts.join(''));
    preloadContentImages(el('publicMain'));
    bindGalleryLightbox(el('publicMain'));
    bindPostClicks('#publicMain');
    $$('#publicMain .notice-list [data-post]').forEach(function (li) {
      li.style.cursor = 'pointer';
    });
    // Ảnh đã cache: bỏ trạng thái loading để xem trước hiện ngay
    $$('#publicMain .post-thumb img').forEach(function (img) {
      if (img.complete && img.naturalWidth) {
        var p = img.parentNode;
        if (p) p.classList.remove('is-loading');
      }
    });
    renderIcons(el('publicMain'));
  }

  function openPublicPost(id) {
    id = String(id || '').trim();
    if (!id) return;
    // Khóa ngay — không để API khác đè mất bài
    state.viewingPostId = id;

    function paintArticle(p, bodyHtml, loading) {
      if (!p) return;
      var html = bodyHtml || '';
      if (html) {
        html = html.replace(/<img\b[^>]*>/gi, function (tag) {
          tag = tag.replace(/src=(['"])(https?:[^'"]+)\1/i, function (_, q, u) {
            // Không đụng link PDF / file — chỉ xử lý URL ảnh
            if (!isImageUrl(u) && !/drive\.google|googleusercontent|thumbnail\?id=/i.test(u)) return 'src=' + q + u + q;
            if (/\.pdf(\?|#|$)/i.test(u)) return 'src=' + q + u + q;
            return 'src=' + q + publicImgSrc(u) + q;
          });
          return tag.replace(/<img\b/i, '<img referrerpolicy="no-referrer"');
        });
        // Đảm bảo iframe PDF Drive không bị đổi sang lh3
        html = html.replace(/<iframe([^>]*src=['"][^'"]*drive\.google\.com[^'"]*['"][^>]*)>/gi, function (tag) {
          return tag.replace(/src=(['"])(https?:[^'"]+)\1/i, function (_, q, u) {
            var id = extractDriveId(u);
            if (id) return 'src=' + q + ('https://drive.google.com/file/d/' + id + '/preview') + q;
            return 'src=' + q + u + q;
          });
        });
        html = html.replace(/<div([^>]*class=["'][^"']*media-gallery[^"']*["'][^>]*)>/gi, function (full, attrs) {
          var layout = '1';
          var m1 = attrs.match(/media-gallery-([1-4])/);
          if (m1) layout = m1[1];
          var m2 = attrs.match(/data-layout=["']([1-4])["']/);
          if (m2) layout = m2[1];
          attrs = attrs.replace(/class=(['"])([^'"]*)\1/i, function (_, q, cls) {
            cls = cls.replace(/media-gallery-[1-4]/g, '').replace(/\s+/g, ' ').trim();
            if (cls.indexOf('media-gallery') < 0) cls = (cls + ' media-gallery').trim();
            cls = cls + ' media-gallery-' + layout;
            return 'class=' + q + cls + q;
          });
          if (!/data-layout=/.test(attrs)) attrs += ' data-layout="' + layout + '"';
          return '<div' + attrs + '>';
        });
      }
      var dt = (p.publishedAt || p.createdAt || '').toString().slice(0, 10);
      state.viewingPostId = String(p.postId || id || '');
      try {
        window.history.replaceState({ postId: state.viewingPostId }, '', postShareUrl(state.viewingPostId));
      } catch (e) {}

      var body;
      if (loading) {
        body = '<div class="article-loading"><span class="post-thumb-spinner"></span><p class="dim">Đang tải nội dung…</p></div>' +
          (p.summary ? ('<p class="article-summary-preview">' + esc(p.summary) + '</p>') : '');
      } else if (html) {
        body = html;
      } else {
        body = p.summary
          ? ('<p>' + esc(p.summary) + '</p>')
          : '<p class="dim">Chưa có nội dung chi tiết.</p>';
      }

      setHtml('#publicMain',
        '<article class="panel article">' +
        '<span class="tag">' + esc(p.category || 'Thông báo') + '</span>' +
        '<h1>' + esc(p.title || '') + '</h1>' +
        '<p class="dim">' + esc(p.summary || '') + (dt ? ' · ' + esc(dt) : '') + '</p>' +
        '<div class="article-body" id="articleBody">' + body + '</div>' +
        '<p class="article-actions" style="margin-top:18px;display:flex;flex-wrap:wrap;gap:8px">' +
        '<button type="button" class="btn btn-outline" id="backPub">← Quay lại</button>' +
        '<button type="button" class="btn btn-primary" id="sharePostBtn">Chia sẻ bài viết</button>' +
        '</p></article>');
      if (!loading && html) {
        activateHtmlEmbeds(el('publicMain') || document);
        bindEmbedFullscreen(el('publicMain'));
        bindGalleryLightbox(el('publicMain'));
        preloadContentImages(el('publicMain'));
      }
      var b = el('backPub');
      if (b) b.onclick = function () {
        restorePublicView();
      };
      var sh = el('sharePostBtn');
      if (sh) sh.onclick = function () {
        copyPostLink(state.viewingPostId || p.postId);
      };
    }

    var local = (state.posts || []).find(function (x) { return String(x.postId) === id; });

    // 1) Hiện khung bài NGAY (tiêu đề + tóm tắt) — không chờ API
    if (local) {
      if (local.contentHtml) {
        paintArticle(local, local.contentHtml, false);
        return;
      }
      paintArticle(local, '', true);
    } else {
      // Chưa có trong memory: khung tối thiểu
      paintArticle({ postId: id, title: 'Đang mở bài viết…', category: '', summary: '' }, '', true);
    }

    // 2) Lấy nội dung đầy đủ ngầm rồi đổ vào
    var action = state.token ? 'getPost' : 'publicGetPost';
    api(action, { postId: id }).then(function (full) {
      if (state.viewingPostId !== id) return; // đã thoát bài khác
      if (!full) {
        if (local) paintArticle(local, local.contentHtml || '', false);
        return;
      }
      // Cache contentHtml vào state.posts để lần sau mở liền
      var i, found = false;
      for (i = 0; i < (state.posts || []).length; i++) {
        if (String(state.posts[i].postId) === id) {
          state.posts[i].contentHtml = full.contentHtml || state.posts[i].contentHtml || '';
          state.posts[i].title = full.title || state.posts[i].title;
          state.posts[i].summary = full.summary || state.posts[i].summary;
          state.posts[i].category = full.category || state.posts[i].category;
          state.posts[i].thumbnailUrl = full.thumbnailUrl || state.posts[i].thumbnailUrl;
          found = true;
          break;
        }
      }
      if (!found) {
        state.posts = state.posts || [];
        state.posts.unshift(full);
      }
      paintArticle(full, full.contentHtml || '', false);
    }).catch(function (e) {
      if (state.viewingPostId !== id) return;
      if (local) paintArticle(local, local.contentHtml || '', false);
      else toast(e.message || 'Không tìm thấy bài viết');
    });
  }

  /* ===== WORKSPACE ===== */
  function showWork() {
    state.mode = 'work';
    hide('#publicApp'); show('#workApp');
    paintSide(); renderDashboard();
  }

  function paintSide() {
    var cfg = state.config || {};
    setText('#sideSchool', cfg.schoolName || 'Làm việc');
    setText('#sideRole', (state.user && state.user.groupCode) || 'USER');
    setText('#whoName', (state.user && (state.user.fullName || state.user.username)) || '');
    setText('#ava', ((state.user && state.user.fullName) || 'U').charAt(0).toUpperCase());
    applyLogo();
    var html = '<div class="grp">Nội dung</div>';
    html += sideBtn('POSTS', '📰', 'Tin tức & thông báo');
    html += sideBtn('POST_NEW', '✎', 'Viết bài mới');
    if (state.isAdmin) {
      html += '<div class="grp">Quản trị</div>';
      html += sideBtn('APPS', '▦', 'Ứng dụng');
      html += sideBtn('MENUS', '🔗', 'Menu trang chủ');
      html += sideBtn('USERS', '👤', 'Tài khoản');
      html += sideBtn('CONFIG', '⚙', 'Cấu hình & ảnh');
    }
    setHtml('#sideNav', html);
    $$('#sideNav [data-side]').forEach(function (b) {
      b.onclick = function () {
        $$('#sideNav [data-side]').forEach(function (x) { x.classList.remove('active'); });
        b.classList.add('active');
        var s = el('side'); if (s) s.classList.remove('open');
        var ov = el('sideOverlay'); if (ov) ov.classList.remove('show');
        navSide(b.getAttribute('data-side'));
      };
    });
  }

  function sideBtn(id, ico, title) {
    return '<button type="button" data-side="' + esc(id) + '"><span class="nav-ico">' + ico + '</span><span>' + esc(title) + '</span></button>';
  }

  // Token để bỏ qua response cũ khi user bấm menu khác trước khi tải xong
  var sideNavToken = 0;
  var listCache = { posts: null, postsAt: 0, apps: null, appsAt: 0, menus: null, menusAt: 0, users: null, usersAt: 0 };
  var LIST_CACHE_MS = 15000;

  function showWorkLoading(title) {
    // Không làm mờ màn hình — chỉ đổi breadcrumb, giữ nội dung cũ đến khi dữ liệu về
    if (title) setText('#crumb', title);
  }
  function clearWorkLoading() {}


  function navSide(id) {
    sideNavToken++;
    if (id === 'POSTS') return renderPostsList();
    if (id === 'POST_NEW') return renderPostForm(null);
    if (id === 'APPS') return renderAppsCrud();
    if (id === 'MENUS') return renderMenusCrud();
    if (id === 'USERS') return renderUsersCrud();
    if (id === 'CONFIG') return renderConfig();
  }

  function renderDashboard() {
    setText('#crumb', 'Tổng quan');
    var name = (state.user && state.user.fullName) || 'bạn';
    var cards = cardGo('POSTS', '📰', 'Tin tức', 'Xem · sửa · xóa') +
      cardGo('POST_NEW', '✎', 'Viết bài', 'Gắn danh mục / menu');
    if (state.isAdmin) {
      cards += cardGo('MENUS', '🔗', 'Menu trang chủ', 'Mục công khai') +
        cardGo('CONFIG', '⚙', 'Cấu hình & ảnh', 'Banner, gallery, liên hệ') +
        cardGo('APPS', '▦', 'Ứng dụng', 'Thêm · sửa · xóa') +
        cardGo('USERS', '👤', 'Tài khoản', 'Thêm người dùng');
    }
    setHtml('#workMain',
      '<div class="panel"><h2>Xin chào, ' + esc(name) + '</h2>' +
      '<p class="dim">Đăng bài chọn <b>danh mục đúng tên menu</b> để hiện khi khách bấm menu đó.</p>' +
      '<div class="grid" style="margin-top:16px">' + cards + '</div></div>');
    $$('#workMain [data-go]').forEach(function (b) {
      b.onclick = function () { navSide(b.getAttribute('data-go')); };
    });
  }

  function cardGo(id, ico, title, desc) {
    return '<button type="button" class="card hover-lift" data-go="' + id + '">' +
      '<span class="badge-ico" style="background:#1e4a8c">' + ico + '</span>' +
      '<span><b>' + title + '</b><small>' + desc + '</small></span></button>';
  }

  function field(label, name, val, type) {
    val = val == null ? '' : val;
    type = type || 'text';
    if (type === 'textarea') {
      return '<label class="span2">' + label + '<textarea name="' + name + '" rows="4">' + esc(val) + '</textarea></label>';
    }
    if (type === 'select-status') {
      return '<label>' + label + '<select name="' + name + '">' +
        '<option value="ON"' + (val === 'OFF' ? '' : ' selected') + '>Bật</option>' +
        '<option value="OFF"' + (val === 'OFF' ? ' selected' : '') + '>Tắt</option></select></label>';
    }
    if (type === 'select-cat') {
      var opts = categoryNames().map(function (n) {
        return '<option value="' + esc(n) + '"' + (val === n ? ' selected' : '') + '>' + esc(n) + '</option>';
      }).join('');
      return '<label>' + label + '<select name="' + name + '">' + opts + '</select></label>';
    }
    return '<label class="' + (name === 'summary' || type === 'url' ? 'span2' : '') + '">' + label +
      '<input name="' + name + '" type="' + (type === 'url' ? 'url' : type) + '" value="' + esc(val) + '"></label>';
  }

  function renderPostsList() {
    var myToken = sideNavToken;
    showWorkLoading('Tin tức & thông báo');
    var now = Date.now();
    var loader;
    if (listCache.posts && (now - listCache.postsAt) < LIST_CACHE_MS) {
      loader = Promise.resolve(listCache.posts);
    } else {
      loader = api('listAllPosts').then(function (posts) {
        listCache.posts = posts;
        listCache.postsAt = Date.now();
        return posts;
      }).catch(function () {
        return api('bootstrap').then(function (d) { apply(d, true); return state.posts || []; });
      });
    }
    loader.then(function (posts) {
      if (myToken !== sideNavToken) return; // đã chuyển menu khác
      if (!Array.isArray(posts)) posts = state.posts || [];
      state._allPosts = posts;
      function draw(filter, fromD, toD, pageNo) {
        var q = (filter || '').toLowerCase().trim();
        fromD = fromD || '';
        toD = toD || '';
        pageNo = Math.max(1, Number(pageNo) || 1);
        var list = posts.filter(function (p) {
          var dt = (p.publishedAt || p.createdAt || p.updatedAt || '').toString().slice(0, 10);
          if (fromD && dt && dt < fromD) return false;
          if (toD && dt && dt > toD) return false;
          if (!q) return true;
          return (p.title + ' ' + p.category + ' ' + (p.summary || '')).toLowerCase().indexOf(q) >= 0;
        });
        // Admin: mỗi trang tối đa 10 bài viết, phân trang theo kết quả lọc.
        var pageSize = 10;
        var totalPages = Math.max(1, Math.ceil(list.length / pageSize));
        pageNo = Math.min(pageNo, totalPages);
        var pagePosts = list.slice((pageNo - 1) * pageSize, pageNo * pageSize);
        var rows = pagePosts.map(function (p) {
          var dt = (p.publishedAt || p.createdAt || p.updatedAt || '').toString().slice(0, 10);
          return '<tr><td><b>' + esc(p.title) + '</b><div class="dim" style="font-size:11px">' +
            esc(p.category || '') + ' · ' + esc(p.status || '') + ' · ' + esc(dt || '—') + '</div></td>' +
            '<td class="actions"><span class="btn-group">' +
            '<button type="button" class="btn-sm" data-edit="' + esc(p.postId) + '">Sửa</button>' +
            '<button type="button" class="btn-sm btn-danger" data-del="' + esc(p.postId) + '">Xóa</button></span></td></tr>';
        }).join('');
        var pagerHtml = '';
        if (list.length > pageSize) {
          var pageNumbers = [];
          // Luôn có các trang đầu, các trang lân cận trang hiện tại và trang cuối.
          [1, 2, 3, pageNo - 1, pageNo, pageNo + 1, totalPages].forEach(function (n) {
            if (n >= 1 && n <= totalPages && pageNumbers.indexOf(n) < 0) pageNumbers.push(n);
          });
          pageNumbers.sort(function (a, b) { return a - b; });
          var last = 0;
          var buttons = pageNumbers.map(function (n) {
            var html = '';
            if (last && n - last > 1) html += '<span class="dim" style="padding:0 5px">…</span>';
            html += '<button type="button" class="page-btn' + (n === pageNo ? ' active' : '') +
              '" data-post-page="' + n + '">' + n + '</button>';
            last = n;
            return html;
          }).join('');
          if (pageNo < totalPages) {
            buttons += '<button type="button" class="page-btn" data-post-page="' + totalPages + '">Cuối</button>';
          }
          pagerHtml = '<div class="pager"><div class="pager-info">Trang ' + pageNo + '/' + totalPages +
            ' · ' + list.length + ' bài viết</div><div class="pager-nums">' + buttons + '</div></div>';
        } else if (list.length) {
          pagerHtml = '<p class="pager-info-solo">Hiển thị ' + list.length + ' bài viết</p>';
        }
        setHtml('#workMain',
          '<div class="panel"><div class="toolbar"><h3 style="margin:0">Bài viết</h3>' +
          '<button type="button" class="btn btn-primary" id="btnNewPost">+ Viết bài</button></div>' +
          '<div class="search-bar">' +
          '<input type="search" id="postSearch" placeholder="Tìm tiêu đề, danh mục…" value="' + esc(filter || '') + '">' +
          '<label class="dim">Từ <input type="date" id="dateFrom" value="' + esc(fromD) + '"></label>' +
          '<label class="dim">đến <input type="date" id="dateTo" value="' + esc(toD) + '"></label>' +
          '<button type="button" class="btn-sm" id="btnFilterDate">Lọc</button></div>' +
          (rows
            ? '<div class="table-wrap"><table class="table"><thead><tr><th>Bài (ngày)</th><th></th></tr></thead><tbody>' + rows + '</tbody></table></div>'
            : '<div class="empty">Không có bài phù hợp.</div>') +
          pagerHtml +
          '<p class="dim" style="margin-top:10px">Lọc theo từ khóa và khoảng ngày đăng.</p></div>');
        el('btnNewPost').onclick = function () { renderPostForm(null); };
        function rerun(nextPage) {
          draw(
            (el('postSearch') && el('postSearch').value) || '',
            (el('dateFrom') && el('dateFrom').value) || '',
            (el('dateTo') && el('dateTo').value) || '',
            nextPage || 1
          );
        }
        var se = el('postSearch');
        if (se) se.onkeydown = function (ev) { if (ev.key === 'Enter') rerun(); };
        var bf = el('btnFilterDate');
        if (bf) bf.onclick = rerun;
        $$('#workMain [data-post-page]').forEach(function (b) {
          b.onclick = function () { rerun(Number(b.getAttribute('data-post-page')) || 1); };
        });

        $$('#workMain [data-edit]').forEach(function (b) {
          b.onclick = function () {
            var p = posts.find(function (x) { return x.postId === b.getAttribute('data-edit'); });
            renderPostForm(p || { postId: b.getAttribute('data-edit') });
          };
        });
        $$('#workMain [data-del]').forEach(function (b) {
          b.onclick = function () {
            if (!confirm('Xóa bài viết này vĩnh viễn?')) return;
            api('deletePost', { postId: b.getAttribute('data-del') })
              .then(function () { listCache.posts = null; listCache.postsAt = 0; toast('Đã xóa'); renderPostsList(); })
              .catch(function (e) { toast(e.message); });
          };
        });
      }
      draw('', '', '', 1);
    }).catch(function (e) {
      setHtml('#workMain', '<div class="panel"><p class="err">' + esc(e.message) + '</p></div>');
    });
  }

  function renderPostForm(post) {
    post = post || {};
    setText('#crumb', post.postId ? 'Sửa bài' : 'Viết bài mới');
    var today = new Date().toISOString().slice(0, 10);

    // Tách ảnh, PDF, HTML embed từ contentHtml cũ để đưa vào form
    var extraImgs = [];
    var extraPdfs = [];
    var extraHtmlFiles = []; // { name, html }
    var bodySeed = '';
    var layoutSeed = '1';
    try {
      if (post.contentHtml) {
        var tmp = String(post.contentHtml);
        var mm;
        // Layout gallery (nếu có)
        var reLay = /class=["'][^"']*media-gallery-([1-4])[^"']*["']/i;
        var lm = reLay.exec(tmp);
        if (lm) layoutSeed = lm[1];
        // Ảnh trong gallery hoặc media-img đơn (+ chú thích)
        var reImg = /<div class="media-img"[^>]*>[\s\S]*?<img[^>]+src=["'](https?:[^"']+)["'][^>]*>[\s\S]*?(?:<p class="media-cap">([\s\S]*?)<\/p>)?[\s\S]*?<\/div>/gi;
        while ((mm = reImg.exec(tmp))) {
          var cap = (mm[2] || '').replace(/<[^>]+>/g, '').trim();
          extraImgs.push({ url: mm[1], caption: cap });
        }
        if (!extraImgs.length) {
          reImg = /<p class="media-img">[\s\S]*?<img[^>]+src=["'](https?:[^"']+)["'][^>]*>[\s\S]*?<\/p>/gi;
          while ((mm = reImg.exec(tmp))) {
            extraImgs.push({ url: mm[1], caption: '' });
          }
        }
        // Google Forms đã nhúng: đưa URL trở lại ô chỉnh sửa khi sửa bài.
        // Hỗ trợ cả bài cũ (iframe) và bài mới (chỉ nút Open Tab).
        var reForm = /<div class="media-embed-wrap[^"]*media-form[^"]*"[^>]*>[\s\S]*?<\/div>/gi;
        while ((mm = reForm.exec(tmp))) {
          var formBlock = mm[0];
          var formUrlMatch = /(?:data-form-url|href|src)=["'](https?:[^"']+)["']/i.exec(formBlock);
          if (formUrlMatch) extraPdfs.push({ url: formUrlMatch[1].replace(/[?&]embedded=true(?:&|$)/i, '').replace(/[?&]$/, ''), title: 'Khảo sát Google Forms' });
        }
        // PDF
        var rePdf = /<div class="media-pdf"[\s\S]*?<iframe[^>]+src=["'](https?:[^"']+)["'][^>]*>[\s\S]*?<\/div>/gi;
        while ((mm = rePdf.exec(tmp))) {
          extraPdfs.push({ url: mm[1], title: 'Tài liệu PDF' });
        }
        // HTML nhúng (data-html-b64 / srcdoc / bản cũ)
        var reB64 = /<div class="media-embed-wrap"[^>]*data-name=["']([^"']*)["'][^>]*data-html-b64=["']([^"']*)["'][^>]*>/gi;
        while ((mm = reB64.exec(tmp))) {
          extraHtmlFiles.push({ name: mm[1] || 'file.html', html: b64ToUtf8(mm[2]) });
        }
        if (!extraHtmlFiles.length) {
          reB64 = /<div class="media-embed-wrap"[^>]*data-html-b64=["']([^"']*)["'][^>]*data-name=["']([^"']*)["'][^>]*>/gi;
          while ((mm = reB64.exec(tmp))) {
            extraHtmlFiles.push({ name: mm[2] || 'file.html', html: b64ToUtf8(mm[1]) });
          }
        }
        if (!extraHtmlFiles.length) {
          var reWrap = /<div class="media-embed-wrap"[^>]*data-name=["']([^"']*)["'][^>]*>[\s\S]*?srcdoc=["']([^"']*)["'][\s\S]*?<\/div>/gi;
          while ((mm = reWrap.exec(tmp))) {
            var decoded = mm[2]
              .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
              .replace(/&#39;/g, "'").replace(/&amp;/g, '&');
            extraHtmlFiles.push({ name: mm[1] || 'file.html', html: decoded });
          }
        }
        // Body text: bỏ media blocks
        var clean = tmp
          .replace(/<div class="media-gallery[\s\S]*?<\/div>/gi, '')
          .replace(/<div class="media-img"[\s\S]*?<\/div>/gi, '')
          .replace(/<p class="media-img">[\s\S]*?<\/p>/gi, '')
          .replace(/<div class="media-pdf"[\s\S]*?<\/div>/gi, '')
          .replace(/<div class="media-embed-wrap"[\s\S]*?<\/div>/gi, '')
          .replace(/<div class="media-embed"[\s\S]*?<\/div>/gi, '')
          .replace(/<div class="media-video">[\s\S]*?<\/div>/gi, '');
        bodySeed = stripHtml(clean);
      }
    } catch (e) {}

    setHtml('#workMain',
      '<div class="panel form-panel">' +
      '<h3>' + (post.postId ? 'Sửa bài viết' : 'Viết bài mới') + '</h3>' +
      '<form id="postForm" class="form form-post">' +
      '<input type="hidden" name="postId" value="' + esc(post.postId || '') + '">' +

      '<div class="form-section">' +
      '<div class="form-section-title">Thông tin bài</div>' +
      '<div class="form-grid-2">' +
      field('Tiêu đề', 'title', post.title) +
      field('Danh mục / Menu', 'category', post.category || categoryNames()[0], 'select-cat') +
      field('Tóm tắt', 'summary', post.summary) +
      field('Ngày đăng', 'publishedAt', (post.publishedAt || today).slice(0, 10), 'date') +
      '</div></div>' +

      '<div class="form-section">' +
      '<div class="form-section-title">Ảnh đại diện & video</div>' +
      '<div class="form-grid-2">' +
      field('Ảnh đại diện (URL)', 'thumbnailUrl', post.thumbnailUrl, 'url') +
      field('Video YouTube / .mp4 (URL)', 'videoUrl', '', 'url') +
      '</div></div>' +

      '<div class="form-section">' +
      '<div class="form-section-title">Nội dung bài viết</div>' +
      '<p class="dim" style="margin:0 0 8px">Gõ văn bản. Dán link thường → thành liên kết. Dán link ảnh → hiện ảnh. Ảnh/PDF/embed sẽ được đặt <b>cuối bài</b>.</p>' +
      field('Nội dung', 'bodyText', bodySeed, 'textarea') +
      '</div>' +

      '<div class="form-section">' +
      '<div class="form-section-title">Ảnh trong bài (đặt cuối bài)</div>' +
      '<div class="img-block">' +
      '<div class="img-block-head"><b>Danh sách ảnh</b><span class="dim">Upload hoặc dán URL</span></div>' +
      '<div id="imgList" class="img-list"></div>' +
      '<div class="btn-group img-actions">' +
      '<button type="button" class="btn btn-outline" id="btnAddImgUrl">+ Thêm URL ảnh</button>' +
      '<label class="btn btn-outline file-btn">Upload ảnh<input type="file" id="postImgFile" accept="image/*" hidden multiple></label>' +
      '<div class="img-layout-row">' +
      '<select id="imgLayout" name="imgLayout" title="Bố cục ảnh hiển thị" aria-label="Bố cục ảnh hiển thị">' +
      '<option value="1">Tuần tự (1 ảnh / hàng)</option>' +
      '<option value="2">Ảnh đôi (2 ảnh / hàng)</option>' +
      '<option value="3">3 ảnh / hàng</option>' +
      '<option value="4">4 ảnh / hàng</option>' +
      '</select></div>' +
      '<span class="dim" id="upMsg"></span></div></div></div>' +

      '<div class="form-section">' +
      '<div class="form-section-title">PDF đính kèm (nhúng xem trong bài)</div>' +
      '<div class="img-block">' +
      '<div class="img-block-head"><b>Đường dẫn PDF</b><span class="dim">Dán link PDF hoặc Google Drive vào ô bên dưới</span></div>' +
      '<div class="media-url-entry"><input type="url" id="pdfUrlInput" placeholder="Dán URL PDF / link Google Drive tại đây" inputmode="url"><button type="button" class="btn btn-outline" id="btnAddPdfUrl">Thêm PDF</button></div>' +
      '<div id="pdfList" class="img-list"></div>' +
      '<div class="btn-group img-actions">' +
      '<label class="btn btn-outline file-btn">Upload PDF<input type="file" id="postPdfFile" accept="application/pdf,.pdf" hidden multiple></label>' +
      '<span class="dim" id="upPdfMsg"></span></div></div></div>' +

      '<div class="form-section">' +
      '<div class="form-section-title">Khảo sát Google Forms</div>' +
      '<div class="img-block">' +
      '<div class="img-block-head"><b>Đường dẫn biểu mẫu</b><span class="dim">Dán link gửi biểu mẫu Google Forms</span></div>' +
      '<div class="media-url-entry"><input type="url" id="formUrlInput" placeholder="https://docs.google.com/forms/.../viewform" inputmode="url"><button type="button" class="btn btn-outline" id="btnAddFormUrl">Thêm khảo sát</button></div>' +
      '<p class="dim" style="margin:8px 0 0">Biểu mẫu được nhúng trong bài viết; người đọc có thể mở khảo sát bên ngoài nếu điện thoại không hiển thị.</p>' +
      '</div></div>' +

      '<div class="form-section">' +
      '<div class="form-section-title">Nhúng HTML (nạp file .html)</div>' +
      '<div class="img-block">' +
      '<div class="img-block-head"><b>File HTML</b><span class="dim">Chọn file .html — nội dung sẽ hiện cuối bài</span></div>' +
      '<div id="htmlList" class="img-list"></div>' +
      '<div class="btn-group img-actions">' +
      '<label class="btn btn-outline file-btn">Nạp file HTML<input type="file" id="postHtmlFile" accept=".html,.htm,text/html" hidden multiple></label>' +
      '<span class="dim" id="upHtmlMsg"></span></div></div></div>' +


      '<div class="form-section form-section-row">' +
      '<label class="field-inline">Trạng thái' +
      '<select name="status">' +
      '<option value="DRAFT">Nháp</option>' +
      '<option value="PUBLISHED"' + (post.status === 'PUBLISHED' ? ' selected' : '') + '>Công khai</option>' +
      '</select></label>' +
      '<label class="check-inline"><input type="checkbox" name="pinned" value="true"' +
      (post.pinned === true || String(post.pinned) === 'true' ? ' checked' : '') + '> Ghim bài</label>' +
      '</div>' +

      '<div class="form-footer">' +
      '<button class="btn btn-primary" type="submit">Lưu bài viết</button>' +
      '<button class="btn btn-outline" type="button" id="btnCancelPost">Hủy</button>' +
      '</div></form></div>');

    // Chuẩn hoá danh sách ảnh: {url, caption}
    var imgItems = (extraImgs || []).map(function (it) {
      if (typeof it === 'string') return { url: it, caption: '' };
      return { url: String((it && it.url) || ''), caption: String((it && it.caption) || '') };
    }).filter(function (it) { return it.url; });
    var imgLayoutSel = el('imgLayout');
    if (imgLayoutSel) {
      try { imgLayoutSel.value = String(layoutSeed || '1'); } catch (e1) {}
    }
    if (imgLayoutSel && !imgLayoutSel.value) imgLayoutSel.value = '1';
    var pdfItems = extraPdfs.slice(); // {url, title}
    var htmlItems = extraHtmlFiles.slice(); // {name, html}

    function renderImgList() {
      var box = el('imgList');
      if (!box) return;
      if (!imgItems.length) {
        box.innerHTML = '<p class="dim empty-imgs">Chưa có ảnh trong bài.</p>';
        return;
      }
      box.innerHTML = imgItems.map(function (it, i) {
        return '<div class="img-row img-row-cap">' +
          '<img src="' + esc(fixDriveUrl(it.url)) + '" alt="" onerror="this.style.opacity=.25">' +
          '<div class="img-row-fields">' +
          '<input type="text" value="' + esc(it.url) + '" data-i="' + i + '" data-field="url" placeholder="URL ảnh">' +
          '<input type="text" value="' + esc(it.caption || '') + '" data-i="' + i + '" data-field="caption" placeholder="Ghi chú / tên ảnh / nội dung ảnh">' +
          '</div>' +
          '<button type="button" class="btn-sm btn-danger" data-rm="' + i + '">Xóa</button></div>';
      }).join('');
      $$('#imgList [data-rm]').forEach(function (b) {
        b.onclick = function () {
          imgItems.splice(Number(b.getAttribute('data-rm')), 1);
          renderImgList();
        };
      });
      $$('#imgList input[data-i]').forEach(function (inp) {
        inp.onchange = function () {
          var i = Number(inp.getAttribute('data-i'));
          var field = inp.getAttribute('data-field') || 'url';
          if (!imgItems[i]) return;
          imgItems[i][field] = inp.value.trim();
        };
      });
    }

    function renderPdfList() {
      var box = el('pdfList');
      if (!box) return;
      if (!pdfItems.length) {
        box.innerHTML = '<p class="dim empty-imgs">Chưa có PDF.</p>';
        return;
      }
      box.innerHTML = pdfItems.map(function (it, i) {
        var isForm = /google forms/i.test(it.title || '') || /docs\.google\.com\/forms/i.test(it.url || '');
        return '<div class="img-row pdf-row">' +
          '<span class="pdf-icon">' + (isForm ? '📝' : '📄') + '</span>' +
          '<input type="text" value="' + esc(it.url) + '" data-pdf-i="' + i + '" placeholder="' + (isForm ? 'URL Google Forms' : 'URL PDF') + '">' +
          '<button type="button" class="btn-sm btn-danger" data-pdf-rm="' + i + '">Xóa</button></div>';
      }).join('');
      $$('#pdfList [data-pdf-rm]').forEach(function (b) {
        b.onclick = function () {
          pdfItems.splice(Number(b.getAttribute('data-pdf-rm')), 1);
          renderPdfList();
        };
      });
      $$('#pdfList input[data-pdf-i]').forEach(function (inp) {
        inp.onchange = function () {
          var i = Number(inp.getAttribute('data-pdf-i'));
          if (pdfItems[i]) pdfItems[i].url = inp.value.trim();
        };
      });
    }

    function renderHtmlList() {
      var box = el('htmlList');
      if (!box) return;
      if (!htmlItems.length) {
        box.innerHTML = '<p class="dim empty-imgs">Chưa nạp file HTML.</p>';
        return;
      }
      box.innerHTML = htmlItems.map(function (it, i) {
        var sizeHint = it.html ? (Math.round((it.html.length / 1024) * 10) / 10 + ' KB') : '';
        return '<div class="img-row pdf-row">' +
          '<span class="pdf-icon">🌐</span>' +
          '<span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' +
          esc(it.name || 'file.html') +
          (sizeHint ? ' <span class="dim">(' + sizeHint + ')</span>' : '') +
          '</span>' +
          '<button type="button" class="btn-sm btn-danger" data-html-rm="' + i + '">Xóa</button></div>';
      }).join('');
      $$('#htmlList [data-html-rm]').forEach(function (b) {
        b.onclick = function () {
          htmlItems.splice(Number(b.getAttribute('data-html-rm')), 1);
          renderHtmlList();
        };
      });
    }

    renderImgList();
    renderPdfList();
    renderHtmlList();

    el('btnAddImgUrl').onclick = function () {
      var u = prompt('Dán URL ảnh:');
      if (u) { imgItems.push({ url: u.trim(), caption: '' }); renderImgList(); }
    };
    el('postImgFile').onchange = function () {
      var files = Array.prototype.slice.call(el('postImgFile').files || []);
      if (!files.length) return;
      setText('#upMsg', 'Đang tải ' + files.length + ' ảnh…');
      var chain = Promise.resolve();
      files.forEach(function (f) {
        chain = chain.then(function () {
          return uploadFileInput(f).then(function (res) {
            var url = res.url || fixDriveUrl(res.fileId || '');
            imgItems.push({ url: url, caption: (f && f.name) ? String(f.name).replace(/\.[^.]+$/, '') : '' });
            renderImgList();
          });
        });
      });
      chain.then(function () {
        setText('#upMsg', 'Upload xong');
        toast('Đã thêm ảnh');
        el('postImgFile').value = '';
      }).catch(function (err) {
        setText('#upMsg', err.message || 'Lỗi upload');
        toast(err.message || 'Lỗi upload (thử ảnh nhỏ hơn)');
      });
    };

    el('btnAddPdfUrl').onclick = function () {
      var input = el('pdfUrlInput');
      var u = input ? String(input.value || '').trim() : '';
      if (!u) { toast('Vui lòng dán URL PDF hoặc link Google Drive'); if (input) input.focus(); return; }
      pdfItems.push({ url: u, title: 'Tài liệu PDF' });
      if (input) input.value = '';
      renderPdfList();
    };
    el('btnAddFormUrl').onclick = function () {
      var input = el('formUrlInput');
      var u = input ? String(input.value || '').trim() : '';
      if (!u) { toast('Vui lòng dán đường dẫn Google Forms'); if (input) input.focus(); return; }
      if (!/docs\.google\.com\/forms\//i.test(u)) { toast('Đường dẫn chưa đúng định dạng Google Forms'); if (input) input.focus(); return; }
      pdfItems.push({ url: u, title: 'Khảo sát Google Forms' });
      if (input) input.value = '';
      renderPdfList();
    };
    el('postPdfFile').onchange = function () {
      var files = Array.prototype.slice.call(el('postPdfFile').files || []);
      if (!files.length) return;
      setText('#upPdfMsg', 'Đang tải ' + files.length + ' PDF…');
      var chain = Promise.resolve();
      files.forEach(function (f) {
        chain = chain.then(function () {
          return uploadFileInput(f).then(function (res) {
            var url = res.url || (res.fileId ? 'https://drive.google.com/file/d/' + res.fileId + '/view' : '');
            pdfItems.push({ url: url, title: f.name || 'Tài liệu PDF' });
            renderPdfList();
          });
        });
      });
      chain.then(function () {
        setText('#upPdfMsg', 'Upload xong');
        toast('Đã thêm PDF');
        el('postPdfFile').value = '';
      }).catch(function (err) {
        setText('#upPdfMsg', err.message || 'Lỗi upload');
        toast(err.message || 'Lỗi upload PDF');
      });
    };

    el('postHtmlFile').onchange = function () {
      var files = Array.prototype.slice.call(el('postHtmlFile').files || []);
      if (!files.length) return;
      setText('#upHtmlMsg', 'Đang đọc ' + files.length + ' file…');
      var chain = Promise.resolve();
      files.forEach(function (f) {
        chain = chain.then(function () {
          return new Promise(function (resolve, reject) {
            if (f.size > 5 * 1024 * 1024) {
              reject(new Error('File HTML tối đa 5MB: ' + f.name));
              return;
            }
            var reader = new FileReader();
            reader.onerror = function () { reject(new Error('Không đọc được ' + f.name)); };
            reader.onload = function () {
              // Giữ nguyên toàn bộ file (kèm <style>, <link> tuyệt đối, body…)
              // để CSS trong file HTML vẫn được áp dụng trong iframe
              var text = String(reader.result || '');
              htmlItems.push({ name: f.name || 'file.html', html: text });
              renderHtmlList();
              resolve();
            };
            reader.readAsText(f, 'UTF-8');
          });
        });
      });
      chain.then(function () {
        setText('#upHtmlMsg', 'Đã nạp ' + files.length + ' file');
        toast('Đã nạp file HTML');
        el('postHtmlFile').value = '';
      }).catch(function (err) {
        setText('#upHtmlMsg', err.message || 'Lỗi');
        toast(err.message || 'Lỗi đọc HTML');
      });
    };

    el('postForm').onsubmit = function (e) {
      e.preventDefault();
      var form = e.currentTarget;
      if (form.__saving) return;
      form.__saving = true;
      var saveBtn = e.submitter || form.querySelector('button[type="submit"]');
      var oldSaveText = saveBtn ? saveBtn.textContent : '';
      if (saveBtn) saveBtn.textContent = 'Đang lưu…';
      var fd = Object.fromEntries(new FormData(form));
      fd.pinned = !!(form.pinned && form.pinned.checked);

      // Đồng bộ URL ảnh/PDF từ input
      $$('#imgList input[data-i]').forEach(function (inp) {
        var i = Number(inp.getAttribute('data-i'));
        var field = inp.getAttribute('data-field') || 'url';
        if (!imgItems[i]) imgItems[i] = { url: '', caption: '' };
        imgItems[i][field] = inp.value.trim();
      });
      $$('#pdfList input[data-pdf-i]').forEach(function (inp) {
        var i = Number(inp.getAttribute('data-pdf-i'));
        if (pdfItems[i]) pdfItems[i].url = inp.value.trim();
      });
      imgItems = imgItems.filter(function (it) { return it && it.url; }).map(function (it) {
        return { url: fixDriveUrl(it.url), caption: String(it.caption || '').trim() };
      });
      pdfItems = pdfItems.filter(function (it) { return it && it.url; });

      // Nội dung: text (có auto-link + auto-img) + video trước, media cuối
      var body = buildContentHtml(fd.bodyText, '', fd.videoUrl);
      var layoutVal = '1';
      var layoutEl = form.querySelector('#imgLayout') || el('imgLayout');
      if (layoutEl && layoutEl.value) layoutVal = String(layoutEl.value);
      else if (fd.imgLayout) layoutVal = String(fd.imgLayout);
      if (['1','2','3','4'].indexOf(layoutVal) < 0) layoutVal = '1';
      try { console.log('[layout]', layoutVal, 'images', imgItems.length); } catch (eLog) {}
      var mediaHtml = '';
      if (imgItems.length) {
        var imgs = imgItems.map(function (it) {
          var cap = String(it.caption || '').trim();
          var alt = esc(cap || '');
          return '<div class="media-img">' +
            '<img src="' + esc(it.url) + '" alt="' + alt + '" loading="lazy">' +
            (cap ? ('<p class="media-cap">' + esc(cap) + '</p>') : '') +
            '</div>';
        }).join('');
        mediaHtml = '<div class="media-gallery media-gallery-' + layoutVal + '" data-layout="' + layoutVal + '">' + imgs + '</div>';
      }
      var pdfHtml = pdfItems.map(function (it) {
        return buildPdfEmbed(it.url, it.title);
      }).join('');
      var embedHtml = htmlItems.map(function (it) {
        return buildHtmlEmbed(it.name, it.html);
      }).join('');

      // Ảnh, PDF, HTML đặt CUỐI bài viết
      fd.contentHtml = body + mediaHtml + pdfHtml + embedHtml;

      if (!fd.publishedAt) fd.publishedAt = today;
      if (/^\d{4}-\d{2}-\d{2}$/.test(fd.publishedAt)) fd.publishedAt = fd.publishedAt + 'T00:00:00.000Z';
      if (fd.thumbnailUrl) {
        // PDF Drive → lưu dạng thumbnail để card public hiện minh họa
        var tt = resolvePostThumb({ thumbnailUrl: fd.thumbnailUrl, contentHtml: '' });
        fd.thumbnailUrl = tt || publicImgSrc(fd.thumbnailUrl);
      } else if (pdfItems && pdfItems.length) {
        var pt = driveThumbUrl(pdfItems[0].url);
        if (pt) fd.thumbnailUrl = pt;
      }
      if (!fd.postId) delete fd.postId;
      delete fd.bodyText; delete fd.videoUrl;

      api('savePost', fd).then(function () {
        toast('Đã lưu bài viết.');
        listCache.posts = null; listCache.postsAt = 0;
        recentActionButton = null;
        renderPostsList();
      }).catch(function (err) {
        toast('Không lưu được bài viết: ' + (err.message || 'Lỗi không xác định'));
      }).finally(function () {
        form.__saving = false;
        if (saveBtn && saveBtn.isConnected) saveBtn.textContent = oldSaveText || 'Lưu bài viết';
      });
    };
    el('btnCancelPost').onclick = function () { renderPostsList(); };
  }

  function stripHtml(html) {
    if (!html) return '';
    var d = document.createElement('div');
    d.innerHTML = html;
    return (d.textContent || '').trim();
  }

  function renderAppsCrud() {
    if (!state.isAdmin) return toast('Chỉ quản trị');
    var myToken = sideNavToken;
    showWorkLoading('Ứng dụng');
    var now = Date.now();
    var loader = (listCache.apps && (now - listCache.appsAt) < LIST_CACHE_MS)
      ? Promise.resolve(listCache.apps)
      : api('listAppsAdmin').then(function (apps) {
          listCache.apps = apps; listCache.appsAt = Date.now(); return apps;
        });
    loader.then(function (apps) {
      if (myToken !== sideNavToken) return;
      var rows = (apps || []).map(function (a) {
        return '<tr><td><div style="display:flex;align-items:center;gap:10px">' + appIconHtml(a) +
          '<div><b>' + esc(a.title) + '</b><div class="dim" style="font-size:11px">' + esc(a.url) + '</div></div></div></td>' +
          '<td class="actions"><button type="button" class="btn-sm" data-edit="' + esc(a.appId) + '">Sửa</button> ' +
          '<button type="button" class="btn-sm btn-danger" data-del="' + esc(a.appId) + '">Xóa</button></td></tr>';
      }).join('');
      setHtml('#workMain',
        '<div class="panel"><div class="toolbar"><h3 style="margin:0">Ứng dụng</h3>' +
        '<button type="button" class="btn btn-primary" id="btnNewApp">+ Thêm</button></div>' +
        '<div class="table-wrap"><table class="table"><thead><tr><th>Ứng dụng</th><th></th></tr></thead><tbody>' +
        (rows || '<tr><td colspan="2">Chưa có</td></tr>') + '</tbody></table></div>' +
        '<div id="appFormBox" class="hidden" style="margin-top:14px"></div></div>');
      renderIcons(el('workMain'));
      el('btnNewApp').onclick = function () { showAppForm(null, apps); };
      $$('#workMain [data-edit]').forEach(function (b) {
        b.onclick = function () {
          showAppForm(apps.find(function (x) { return x.appId === b.getAttribute('data-edit'); }), apps);
        };
      });
      $$('#workMain [data-del]').forEach(function (b) {
        b.onclick = function () {
          if (!confirm('Xóa?')) return;
          api('deleteApp', { appId: b.getAttribute('data-del') })
            .then(function () { toast('Đã xóa'); renderAppsCrud(); })
            .catch(function (e) { toast(e.message); });
        };
      });
    }).catch(function (e) {
      setHtml('#workMain', '<div class="panel"><p class="err">' + esc(e.message) + '</p></div>');
    });
  }

  function showAppForm(app) {
    app = app || {};
    var box = el('appFormBox');
    if (!box) return;
    box.classList.remove('hidden');
    var curIcon = String(app.iconUrl || 'laptop').trim();
    if (/^https?:\/\//i.test(curIcon)) curIcon = 'laptop';
    box.innerHTML = '<form class="form" id="appForm">' +
      '<input type="hidden" name="appId" value="' + esc(app.appId || '') + '">' +
      field('Tên', 'title', app.title) + field('URL', 'url', app.url, 'url') +
      field('Nhóm', 'category', app.category || 'Chung') + field('Thứ tự', 'sortOrder', app.sortOrder || 10, 'number') +
      '<div class="span2 icon-picker"><label for="appIconSearch">Chọn biểu tượng (giống menu)</label>' +
      '<input id="appIconSearch" type="search" placeholder="Tìm icon: sách, lịch, người..." autocomplete="off">' +
      '<input type="hidden" name="iconUrl" id="appIconValue" value="' + esc(curIcon) + '">' +
      '<div class="icon-picker-preview" id="appIconPreview">' + icon(curIcon) + '<span>' + esc(curIcon) + '</span></div>' +
      '<div class="icon-picker-grid" id="appIconGrid">' + MENU_ICON_CHOICES.map(function (name) {
        return '<button type="button" class="icon-choice" data-icon="' + name + '" title="' + name + '">' +
          icon(name) + '<small>' + name + '</small></button>';
      }).join('') + '</div>' +
      '<p class="dim" style="margin:8px 0 0;font-size:12px">Hoặc dán URL ảnh icon (tùy chọn):</p>' +
      field('URL ảnh icon (để trống nếu dùng icon ở trên)', 'iconUrlCustom', /^https?:\/\//i.test(String(app.iconUrl || '')) ? app.iconUrl : '', 'url') +
      '</div>' +
      '<label class="span2"><button class="btn btn-primary" type="submit">Lưu</button></label></form>';
    renderIcons(box);
    var iconSearch = el('appIconSearch');
    var iconGrid = el('appIconGrid');
    var iconValue = el('appIconValue');
    function filterIcons() {
      var q = String(iconSearch.value || '').toLowerCase().trim();
      $$('.icon-choice', iconGrid).forEach(function (b) {
        b.classList.toggle('hidden', q && b.getAttribute('data-icon').indexOf(q) < 0);
      });
    }
    if (iconSearch) iconSearch.addEventListener('input', filterIcons);
    if (iconGrid) iconGrid.addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-icon]'); if (!b) return;
      iconValue.value = b.getAttribute('data-icon');
      var custom = el('appForm') && el('appForm').querySelector('[name="iconUrlCustom"]');
      if (custom) custom.value = '';
      $$('.icon-choice', iconGrid).forEach(function (x) { x.classList.toggle('selected', x === b); });
      el('appIconPreview').innerHTML = icon(iconValue.value) + '<span>' + esc(iconValue.value) + '</span>';
      renderIcons(el('appIconPreview'));
    });
    var initialChoice = $('.icon-choice[data-icon="' + curIcon + '"]', iconGrid);
    if (initialChoice) initialChoice.classList.add('selected');
    filterIcons();
    el('appForm').onsubmit = function (e) {
      e.preventDefault();
      var d = Object.fromEntries(new FormData(e.target));
      if (!d.appId) delete d.appId;
      var custom = String(d.iconUrlCustom || '').trim();
      if (custom) d.iconUrl = custom;
      else d.iconUrl = String(d.iconUrl || curIcon || 'laptop').trim();
      delete d.iconUrlCustom;
      api('saveApp', d).then(function () {
        toast('Đã lưu');
        listCache.apps = null; listCache.appsAt = 0;
        try { localStorage.removeItem('pbm_public_bootstrap_v1'); } catch (err) {}
        return api('bootstrap');
      }).then(function (boot) {
        if (boot) apply(boot, true);
        renderAppsCrud();
      }).catch(function (err) { toast(err.message); });
    };
  }

  function renderMenusCrud() {
    if (!state.isAdmin) return toast('Chỉ quản trị');
    var myToken = sideNavToken;
    showWorkLoading('Menu trang chủ');
    var now = Date.now();
    var loader = (listCache.menus && (now - listCache.menusAt) < LIST_CACHE_MS)
      ? Promise.resolve(listCache.menus)
      : api('listMenusAdmin').then(function (all) {
          listCache.menus = all; listCache.menusAt = Date.now(); return all;
        });
    loader.then(function (all) {
      if (myToken !== sideNavToken) return;
      var list = (all || []).filter(function (m) {
        return String(m.location || '').toUpperCase() === 'HOME' &&
          m.menuId !== 'M_HOME' && String(m.title || '').toLowerCase() !== 'trang chủ';
      }).map(function (m) {
        return {
          menuId: m.menuId,
          parentId: String(m.parentId || ''),
          title: m.title || '',
          icon: m.icon || 'link',
          url: m.url || '',
          sortOrder: Number(m.sortOrder || 0),
          status: m.status || 'ON',
          location: 'HOME',
          menuType: m.menuType || 'GROUP',
          openMode: m.openMode || 'SAME'
        };
      });

      function childrenOf(pid) {
        return list.filter(function (m) { return String(m.parentId || '') === String(pid || ''); })
          .sort(function (a, b) { return a.sortOrder - b.sortOrder; });
      }
      function depthOf(m, guard) {
        guard = guard || 0;
        if (guard > 5) return 0;
        if (!m.parentId) return 0;
        var p = list.find(function (x) { return x.menuId === m.parentId; });
        return p ? 1 + depthOf(p, guard + 1) : 0;
      }
      function isAncestor(maybeParentId, nodeId) {
        var cur = list.find(function (x) { return x.menuId === maybeParentId; });
        var g = 0;
        while (cur && g < 8) {
          if (cur.menuId === nodeId) return true;
          cur = list.find(function (x) { return x.menuId === cur.parentId; });
          g++;
        }
        return false;
      }

      function renderTree() {
        function rowHtml(m, depth) {
          var kids = childrenOf(m.menuId);
          var pad = 12 + depth * 22;
          return '<div class="menu-tree-item" draggable="true" data-id="' + esc(m.menuId) + '" style="padding-left:' + pad + 'px">' +
            '<span class="menu-drag-handle" title="Kéo để sắp xếp / đưa vào menu cha">⋮⋮</span>' +
            '<span class="menu-tree-ico">' + icon(m.icon) + '</span>' +
            '<span class="menu-tree-title"><b>' + esc(m.title) + '</b>' +
            (depth ? ' <span class="dim">cấp ' + (depth + 1) + '</span>' : '') +
            (m.url ? ' <span class="dim">· link</span>' : '') +
            (m.status === 'OFF' ? ' <span class="dim">(tắt)</span>' : '') +
            '</span>' +
            '<span class="menu-tree-actions">' +
            '<button type="button" class="btn-sm" data-edit="' + esc(m.menuId) + '">Sửa</button> ' +
            '<button type="button" class="btn-sm btn-danger" data-del="' + esc(m.menuId) + '">Xóa</button>' +
            '</span></div>' +
            kids.map(function (c) { return rowHtml(c, depth + 1); }).join('');
        }
        var roots = childrenOf('');
        var html = roots.length
          ? roots.map(function (m) { return rowHtml(m, 0); }).join('')
          : '<p class="dim">Chưa có menu. Bấm «+ Thêm».</p>';
        // Vùng gốc để thả về cấp 1
        html = '<div class="menu-tree-root-zone" data-parent="">⬇ Thả vào đây để đưa về <b>cấp 1</b></div>' + html;
        var box = el('menuTree');
        if (box) {
          box.innerHTML = html;
          renderIcons(box);
          bindTreeDnD();
          bindTreeActions();
        }
      }

      var dragId = null;
      function bindTreeDnD() {
        $$('#menuTree .menu-tree-item').forEach(function (node) {
          node.addEventListener('dragstart', function (e) {
            dragId = node.getAttribute('data-id');
            node.classList.add('dragging');
            try { e.dataTransfer.setData('text/plain', dragId); e.dataTransfer.effectAllowed = 'move'; } catch (err) {}
          });
          node.addEventListener('dragend', function () {
            node.classList.remove('dragging');
            $$('#menuTree .menu-tree-item, #menuTree .menu-tree-root-zone').forEach(function (x) {
              x.classList.remove('drag-over');
            });
            dragId = null;
          });
          node.addEventListener('dragover', function (e) {
            e.preventDefault();
            node.classList.add('drag-over');
          });
          node.addEventListener('dragleave', function () { node.classList.remove('drag-over'); });
          node.addEventListener('drop', function (e) {
            e.preventDefault();
            e.stopPropagation();
            node.classList.remove('drag-over');
            var targetId = node.getAttribute('data-id');
            var srcId = dragId || (e.dataTransfer && e.dataTransfer.getData('text/plain'));
            if (!srcId || srcId === targetId) return;
            var src = list.find(function (x) { return x.menuId === srcId; });
            var target = list.find(function (x) { return x.menuId === targetId; });
            if (!src || !target) return;
            // Không cho kéo vào chính con cháu của nó
            if (isAncestor(targetId, srcId)) {
              toast('Không thể đưa menu cha vào trong menu con.');
              return;
            }
            // Độ sâu tối đa cấp 3 (depth 0,1,2)
            var newDepth = depthOf(target) + 1;
            if (newDepth > 2) {
              toast('Chỉ hỗ trợ tối đa menu cấp 3.');
              return;
            }
            // Thả vào một mục = trở thành con của mục đó, sort cuối danh sách con
            src.parentId = target.menuId;
            var sibs = childrenOf(target.menuId).filter(function (x) { return x.menuId !== srcId; });
            src.sortOrder = sibs.length ? (Math.max.apply(null, sibs.map(function (s) { return s.sortOrder; })) + 10) : 10;
            renderTree();
          });
        });
        var rootZone = $('#menuTree .menu-tree-root-zone');
        if (rootZone) {
          rootZone.addEventListener('dragover', function (e) { e.preventDefault(); rootZone.classList.add('drag-over'); });
          rootZone.addEventListener('dragleave', function () { rootZone.classList.remove('drag-over'); });
          rootZone.addEventListener('drop', function (e) {
            e.preventDefault();
            rootZone.classList.remove('drag-over');
            var srcId = dragId || (e.dataTransfer && e.dataTransfer.getData('text/plain'));
            var src = list.find(function (x) { return x.menuId === srcId; });
            if (!src) return;
            src.parentId = '';
            var roots = childrenOf('').filter(function (x) { return x.menuId !== srcId; });
            src.sortOrder = roots.length ? (Math.max.apply(null, roots.map(function (s) { return s.sortOrder; })) + 10) : 10;
            renderTree();
          });
        }
      }

      function bindTreeActions() {
        $$('#menuTree [data-edit]').forEach(function (b) {
          b.onclick = function (e) {
            e.stopPropagation();
            showMenuForm(list.find(function (x) { return x.menuId === b.getAttribute('data-edit'); }), list);
          };
        });
        $$('#menuTree [data-del]').forEach(function (b) {
          b.onclick = function (e) {
            e.stopPropagation();
            if (!confirm('Xóa menu này? (Menu con sẽ về cấp 1)')) return;
            var id = b.getAttribute('data-del');
            // Con về gốc tạm trên client; server chỉ xóa 1 dòng
            list.forEach(function (m) {
              if (m.parentId === id) m.parentId = '';
            });
            api('deleteMenu', { menuId: id })
              .then(function () {
                listCache.menus = null; listCache.menusAt = 0;
                toast('Đã xóa');
                renderMenusCrud();
              })
              .catch(function (err) { toast(err.message); });
          };
        });
      }

      setHtml('#workMain',
        '<div class="panel"><div class="toolbar"><h3 style="margin:0">Menu công khai</h3>' +
        '<span class="btn-group">' +
        '<button type="button" class="btn btn-outline" id="btnSaveMenuTree">Lưu thứ tự / cấp</button> ' +
        '<button type="button" class="btn btn-primary" id="btnNewMenu">+ Thêm</button></span></div>' +
        '<p class="dim">Kéo ⋮⋮ để <b>đưa menu vào trong menu khác</b> (cấp 2–3) hoặc thả vào vùng «cấp 1». Bấm <b>Lưu thứ tự / cấp</b> để ghi nhận.</p>' +
        '<div id="menuTree" class="menu-tree"></div>' +
        '<div id="menuFormBox" class="hidden" style="margin-top:14px"></div></div>');

      renderTree();

      el('btnNewMenu').onclick = function () { showMenuForm(null, list); };
      el('btnSaveMenuTree').onclick = function () {
        var btn = el('btnSaveMenuTree');
        if (btn) { btn.disabled = true; btn.textContent = 'Đang lưu…'; }
        // Gán lại sortOrder theo thứ tự DFS hiện tại
        var order = 10;
        function walk(pid) {
          childrenOf(pid).forEach(function (m) {
            m.sortOrder = order;
            order += 10;
            walk(m.menuId);
          });
        }
        walk('');
        var chain = Promise.resolve();
        list.forEach(function (m) {
          chain = chain.then(function () {
            return api('saveMenu', {
              menuId: m.menuId,
              parentId: m.parentId || '',
              title: m.title,
              icon: m.icon,
              url: m.url || '',
              sortOrder: m.sortOrder,
              status: m.status,
              location: 'HOME',
              menuType: m.url ? 'LINK' : 'GROUP',
              openMode: 'SAME'
            });
          });
        });
        chain.then(function () {
          listCache.menus = null; listCache.menusAt = 0;
          return api('bootstrap');
        }).then(function (boot) {
          apply(boot, true);
          toast('Đã lưu cấu trúc menu.');
          renderMenusCrud();
        }).catch(function (err) {
          toast(err.message || 'Lỗi lưu menu');
        }).finally(function () {
          if (btn && btn.isConnected) { btn.disabled = false; btn.textContent = 'Lưu thứ tự / cấp'; }
        });
      };
    }).catch(function (e) {
      setHtml('#workMain', '<div class="panel"><p class="err">' + esc(e.message) + '</p></div>');
    });
  }

  function showMenuForm(m, allMenus) {
    m = m || {};
    allMenus = allMenus || [];
    var box = el('menuFormBox');
    if (!box) return;
    box.classList.remove('hidden');
    var parentOpts = '<option value="">— Không (cấp 1) —</option>' +
      allMenus.filter(function (x) {
        return x.menuId && x.menuId !== m.menuId;
      }).map(function (x) {
        var sel = String(m.parentId || '') === String(x.menuId) ? ' selected' : '';
        return '<option value="' + esc(x.menuId) + '"' + sel + '>' + esc(x.title) + '</option>';
      }).join('');
    box.innerHTML = '<form class="form" id="menuForm">' +
      '<input type="hidden" name="menuId" value="' + esc(m.menuId || '') + '">' +
      '<input type="hidden" name="location" value="HOME">' +
      field('Tiêu đề (= danh mục bài viết)', 'title', m.title) +
      '<label>Menu cha (cấp trên)<select name="parentId">' + parentOpts + '</select></label>' +
      '<div class="span2 icon-picker"><label for="menuIconSearch">Chọn biểu tượng</label>' +
      '<input id="menuIconSearch" type="search" placeholder="Tìm icon: trường học, sách, thông báo..." autocomplete="off">' +
      '<input type="hidden" name="icon" id="menuIconValue" value="' + esc(m.icon || 'newspaper') + '">' +
      '<div class="icon-picker-preview" id="menuIconPreview">' + icon(m.icon || 'newspaper') + '<span>' + esc(m.icon || 'newspaper') + '</span></div>' +
      '<div class="icon-picker-grid" id="menuIconGrid">' + MENU_ICON_CHOICES.map(function (name) { return '<button type="button" class="icon-choice" data-icon="' + name + '" title="' + name + '">' + icon(name) + '<small>' + name + '</small></button>'; }).join('') + '</div></div>' +
      field('URL ngoài (tùy chọn)', 'url', m.url || '') +
      field('Thứ tự', 'sortOrder', m.sortOrder || 10, 'number') +
      field('Trạng thái', 'status', m.status || 'ON', 'select-status') +
      '<label class="span2"><button class="btn btn-primary" type="submit">Lưu</button></label></form>';
    renderIcons(box);
    var iconSearch = el('menuIconSearch');
    var iconGrid = el('menuIconGrid');
    var iconValue = el('menuIconValue');
    function filterIcons() {
      var q = String(iconSearch.value || '').toLowerCase().trim();
      $$('.icon-choice', iconGrid).forEach(function (b) {
        b.classList.toggle('hidden', q && b.getAttribute('data-icon').indexOf(q) < 0);
      });
    }
    iconSearch.addEventListener('input', filterIcons);
    iconGrid.addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-icon]'); if (!b) return;
      iconValue.value = b.getAttribute('data-icon');
      $$('.icon-choice', iconGrid).forEach(function (x) { x.classList.toggle('selected', x === b); });
      el('menuIconPreview').innerHTML = icon(iconValue.value) + '<span>' + esc(iconValue.value) + '</span>';
      renderIcons(el('menuIconPreview'));
    });
    var initialChoice = $('.icon-choice[data-icon="' + (m.icon || 'newspaper') + '"]', iconGrid);
    if (initialChoice) initialChoice.classList.add('selected');
    filterIcons();
    el('menuForm').onsubmit = function (e) {
      e.preventDefault();
      var d = Object.fromEntries(new FormData(e.target));
      d.location = 'HOME';
      d.menuType = d.url ? 'LINK' : 'GROUP';
      d.openMode = 'SAME';
      d.parentId = d.parentId || '';
      if (!d.menuId) delete d.menuId;
      api('saveMenu', d).then(function (r) {
        var n = r && r.postsUpdated ? Number(r.postsUpdated) : 0;
        toast(n > 0
          ? ('Đã lưu menu và cập nhật ' + n + ' bài sang danh mục mới (giữ nguyên file/PDF trong bài).')
          : 'Đã lưu menu');
        listCache.menus = null; listCache.menusAt = 0;
        try { localStorage.removeItem('pbm_public_bootstrap_v1'); } catch (e) {}
        return api('bootstrap');
      }).then(function (boot) { apply(boot, true); renderMenusCrud(); })
        .catch(function (err) { toast(err.message); });
    };
  }

  function renderUsersCrud() {
    if (!state.isAdmin) return toast('Chỉ quản trị');
    var myToken = sideNavToken;
    showWorkLoading('Tài khoản');
    var now = Date.now();
    var loader = (listCache.users && (now - listCache.usersAt) < LIST_CACHE_MS)
      ? Promise.resolve(listCache.users)
      : api('listUsers').then(function (users) {
          listCache.users = users; listCache.usersAt = Date.now(); return users;
        });
    loader.then(function (users) {
      if (myToken !== sideNavToken) return;
      var rows = (users || []).map(function (u) {
        return '<tr><td>' + esc(u.username) + '</td><td>' + esc(u.fullName) + '</td><td>' + esc(u.groupCode) + '</td><td>' + esc(u.status) + '</td>' +
          '<td class="actions">' +
          '<button type="button" class="btn-sm" data-edit="' + esc(u.userId) + '">Sửa</button> ' +
          (u.userId === 'U001' ? '' : '<button type="button" class="btn-sm btn-danger" data-del="' + esc(u.userId) + '">Xóa</button>') +
          '</td></tr>';
      }).join('');
      setHtml('#workMain',
        '<div class="panel"><h3>Tài khoản</h3>' +
        '<div class="table-wrap"><table class="table"><thead><tr><th>Username</th><th>Họ tên</th><th>Nhóm</th><th>TT</th><th></th></tr></thead><tbody>' +
        rows + '</tbody></table></div>' +
        '<h4 style="margin-top:16px">Thêm / cập nhật</h4><form class="form" id="userForm">' +
        '<input type="hidden" name="userId" id="editUserId" value="">' +
        field('Username', 'username') + field('Họ tên', 'fullName') +
        field('Mật khẩu (để trống nếu không đổi)', 'password', '', 'password') +
        field('Nhóm', 'groupCode', 'GV') +
        field('Trạng thái', 'status', 'ON', 'select-status') +
        '<label class="span2"><button class="btn btn-primary" type="submit">Lưu tài khoản</button></label></form></div>');
      el('userForm').onsubmit = function (e) {
        e.preventDefault();
        var d = Object.fromEntries(new FormData(e.target));
        if (!d.userId) delete d.userId;
        if (!d.password) delete d.password;
        api('saveUser', d).then(function () { toast('Đã lưu'); renderUsersCrud(); })
          .catch(function (err) { toast(err.message); });
      };
      $$('#workMain [data-edit]').forEach(function (b) {
        b.onclick = function () {
          var u = users.find(function (x) { return x.userId === b.getAttribute('data-edit'); });
          if (!u) return;
          el('editUserId').value = u.userId;
          var f = el('userForm');
          f.username.value = u.username || '';
          f.fullName.value = u.fullName || '';
          f.groupCode.value = u.groupCode || 'GV';
          f.status.value = u.status || 'ON';
          f.password.value = '';
          toast('Đang sửa: ' + u.username);
        };
      });
      $$('#workMain [data-del]').forEach(function (b) {
        b.onclick = function () {
          if (!confirm('Xóa tài khoản này?')) return;
          api('deleteUser', { userId: b.getAttribute('data-del') })
            .then(function () { toast('Đã xóa'); renderUsersCrud(); })
            .catch(function (e) { toast(e.message); });
        };
      });
    }).catch(function (e) {
      setHtml('#workMain', '<div class="panel"><p class="err">' + esc(e.message) + '</p></div>');
    });
  }

  function buildHomeSortItems(config) {
    var defs = [
      { key: 'Intro', label: 'Giới thiệu', fallback: 1 },
      { key: 'Apps', label: 'Ứng dụng thường dùng', fallback: 2 },
      { key: 'Gallery', label: 'Hình ảnh nhà trường', fallback: 3 },
      { key: 'News', label: 'Tin mới nhất', fallback: 4 },
      { key: 'Notice', label: 'Thông báo', fallback: 5 },
      { key: 'Contact', label: 'Liên hệ', fallback: 6 }
    ];
    defs.sort(function (a, b) {
      var av = Number(config['homeOrder' + a.key]) || a.fallback;
      var bv = Number(config['homeOrder' + b.key]) || b.fallback;
      return av - bv;
    });
    return defs.map(function (item, index) {
      return '<div class="home-sort-item" draggable="true" data-sort-key="' + item.key + '">' +
        '<span class="home-sort-grip" aria-label="Kéo để sắp xếp">☰</span>' +
        '<span class="home-sort-name">' + item.label + '</span>' +
        '<span class="home-sort-number">' + (index + 1) + '</span>' +
        '<input type="hidden" name="homeOrder' + item.key + '" value="' + (index + 1) + '">' +
      '</div>';
    }).join('');
  }

  function bindHomeSort() {
    var list = el('homeSortList');
    if (!list) return;
    var dragged = null;
    function renumber() {
      $$('.home-sort-item', list).forEach(function (item, index) {
        var number = $('.home-sort-number', item);
        var input = $('input[type=hidden]', item);
        if (number) number.textContent = String(index + 1);
        if (input) input.value = String(index + 1);
      });
    }
    list.addEventListener('dragstart', function (event) {
      var item = event.target.closest('.home-sort-item');
      if (!item) return;
      dragged = item;
      item.classList.add('is-dragging');
      if (event.dataTransfer) { event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('text/plain', item.dataset.sortKey); }
    });
    list.addEventListener('dragover', function (event) {
      event.preventDefault();
      var target = event.target.closest('.home-sort-item');
      if (!dragged || !target || target === dragged) return;
      var rect = target.getBoundingClientRect();
      var after = event.clientY > rect.top + rect.height / 2;
      list.insertBefore(dragged, after ? target.nextSibling : target);
    });
    list.addEventListener('drop', function (event) { event.preventDefault(); renumber(); });
    list.addEventListener('dragend', function () {
      if (dragged) dragged.classList.remove('is-dragging');
      dragged = null; renumber();
    });
    renumber();
  }


  function buildHomeNewsMenuChecks(cfg) {
    cfg = cfg || {};
    function parseSel(raw) {
      var s = String(raw || '').trim();
      if (!s) return ['Tin tức', 'Thông báo', 'Hoạt động'];
      try {
        if (s.charAt(0) === '[') {
          var a = JSON.parse(s);
          if (Array.isArray(a) && a.length) return a.map(String);
        }
      } catch (e) {}
      var parts = s.split(/\|\||\n|;/).map(function (x) { return x.trim(); }).filter(Boolean);
      return parts.length ? parts : ['Tin tức', 'Thông báo', 'Hoạt động'];
    }
    var selected = parseSel(cfg.homeNewsMenus);
    var selectedMap = {};
    selected.forEach(function (t) { selectedMap[String(t).trim().toLowerCase()] = true; });
    var menus = (state.menus || []).filter(function (m) {
      if (String(m.status) === 'OFF') return false;
      if (m.menuId === 'M_HOME' || String(m.title || '').toLowerCase() === 'trang chủ') return false;
      // Chỉ menu nội dung (không bắt buộc URL ngoài)
      return true;
    });
    // sort by sortOrder
    menus = menus.slice().sort(function (a, b) {
      return Number(a.sortOrder || 0) - Number(b.sortOrder || 0);
    });
    if (!menus.length) {
      return '<p class="dim">Chưa có menu công khai. Hãy tạo menu trước.</p>';
    }
    return menus.map(function (m) {
      var title = String(m.title || '').trim();
      if (!title) return '';
      var on = !!selectedMap[title.toLowerCase()];
      return '<label class="switch-row"><input type="checkbox" name="homeNewsMenu" value="' + esc(title) + '"' +
        (on ? ' checked' : '') + '> <span>' + esc(title) + '</span></label>';
    }).join('');
  }

  function renderConfig() {
    if (!state.isAdmin) return toast('Chỉ quản trị');
    setText('#crumb', 'Cấu hình & ảnh');
    var c = state.config || {};
    var gCount = Number(c.galleryCount || 4) || 4;
    function chk(name, label, on) {
      return '<label class="switch-row"><input type="checkbox" name="' + name + '" value="true"' +
        (on ? ' checked' : '') + '> <span>' + label + '</span></label>';
    }
    var galFields = '';
    for (var i = 1; i <= Math.max(gCount, 4); i++) {
      galFields += field('Gallery ' + i + ' (URL)', 'gallery' + i, c['gallery' + i] || '', 'url');
    }
    setHtml('#workMain',
      '<div class="panel form-panel"><h3>Cấu hình cổng</h3><form id="cfgForm">' +
      '<div class="form-section"><div class="form-section-title">Thông tin & logo</div><div class="form-grid-2">' +
      field('Tên trường', 'schoolName', c.schoolName) +
      field('Logo (URL)', 'logoUrl', c.logoUrl, 'url') +
      field('Dòng mô tả dưới tên trường', 'headerSubtitle', c.headerSubtitle || 'Thông tin công khai') +
      field('Tiêu đề cột Hệ thống ở chân trang', 'footerSystemTitle', c.footerSystemTitle || 'Hệ thống') +
      field('Mô tả cột Hệ thống ở chân trang', 'footerSystemText', c.footerSystemText || 'Cổng thông tin · Nội bộ nhà trường') +
      field('Địa chỉ', 'address', c.address) +
      field('Vĩ độ bản đồ (Latitude)', 'mapLat', c.mapLat || '', 'text') +
      field('Kinh độ bản đồ (Longitude)', 'mapLng', c.mapLng || '', 'text') +
      '<p class="config-field-help span2">Nhập tọa độ Google Maps dạng số thập phân, ví dụ: 10.3867 và 105.4356. Bản đồ chỉ lấy theo hai tọa độ này, không dò theo địa chỉ.</p>' +
      field('Điện thoại', 'phone', c.phone) +
      field('Email', 'email', c.email) +
      field('Zalo (số điện thoại)', 'zalo', c.zalo || c.zaloPhone || '') +
      field('Facebook / Meta (URL trang)', 'facebook', c.facebook || c.facebookUrl || '') +
      field('Tiêu đề hero', 'welcomeTitle', c.welcomeTitle) +
      '</div>' +
      '<div class="config-text-fields">' +
      '<div class="config-text-field"><label for="cfgWelcomeText">Mô tả ngắn trên trang chủ</label>' +
      '<p class="config-field-help">Nhập vài câu giới thiệu ngắn. Khung nhập được trình bày giống phần nhập nội dung bài viết.</p>' +
      '<textarea id="cfgWelcomeText" name="welcomeText" rows="6" placeholder="Nhập mô tả ngắn về nhà trường…">' + esc(c.welcomeText || '') + '</textarea></div>' +
      '<div class="config-text-field"><label for="cfgIntroHtml">Giới thiệu thêm</label>' +
      '<p class="config-field-help">Nhập nội dung giới thiệu chi tiết. Có thể xuống dòng, chia đoạn và chỉnh chiều cao khung nhập.</p>' +
      '<textarea id="cfgIntroHtml" name="introHtml" rows="10" placeholder="Nhập nội dung giới thiệu chi tiết về nhà trường…">' + esc(c.introHtml || '') + '</textarea></div>' +
      '</div></div>' +
      '<div class="form-section"><div class="form-section-title">Hiển thị trang chủ</div><div class="switch-grid">' +
      chk('showIntro', 'Giới thiệu', cfgOn('showIntro', true)) +
      chk('showApps', 'Ứng dụng thường dùng', cfgOn('showApps', true)) +
      chk('showGallery', 'Hình ảnh nhà trường', cfgOn('showGallery', true)) +
      chk('showNews', 'Tin mới nhất', cfgOn('showNews', true)) +
      chk('showNotice', 'Thông báo', cfgOn('showNotice', true)) +
      chk('showContact', 'Liên hệ', cfgOn('showContact', true)) +
      '</div></div>' +
      '<div class="form-section home-sort-section"><div class="form-section-title">Thứ tự hiển thị trang chủ</div>' +
      '<p class="config-field-help">Kéo biểu tượng ☰ để sắp xếp. Thứ tự mới sẽ được lưu cùng nút Lưu cấu hình.</p>' +
      '<div class="home-sort-list" id="homeSortList">' + buildHomeSortItems(c) + '</div></div>' +
      '<div class="form-section"><div class="form-section-title">Tin mới nhất — chọn menu hiển thị</div>' +
      '<p class="config-field-help">Chọn các menu công khai; bài viết thuộc đúng tên menu (danh mục) sẽ hiện ở khối Tin mới nhất trên trang chủ.</p>' +
      '<div class="switch-grid" id="homeNewsMenuGrid">' + buildHomeNewsMenuChecks(c) + '</div></div>' +
      '<div class="form-section"><div class="form-section-title">Số lượng hiển thị</div><div class="form-grid-2">' +
      field('Số ứng dụng', 'homeAppsLimit', c.homeAppsLimit || '12', 'number') +
      field('Số ảnh gallery', 'galleryCount', String(gCount), 'number') +
      field('Số tin mới nhất', 'homeNewsLimit', c.homeNewsLimit || '6', 'number') +
      field('Số thông báo', 'homeNoticeLimit', c.homeNoticeLimit || '5', 'number') +
      field('Số bài mỗi menu (phân trang)', 'menuPostLimit', c.menuPostLimit || '8', 'number') +
      field('Số tin API', 'homePostLimit', c.homePostLimit || '100', 'number') +
      field('ID thư mục Drive', 'driveFolderId', c.driveFolderId) +
      '</div></div>' +
      '<div class="form-section"><div class="form-section-title">Banner & gallery URL</div><div class="form-grid-2">' +
      field('Banner hero (URL)', 'bannerUrl', c.bannerUrl, 'url') + galFields +
      '</div><div class="btn-group" style="margin-top:10px">' +
      '<label class="btn btn-outline file-btn">Tải logo<input type="file" id="logoFile" accept="image/*,.ico" hidden></label>' +
      '<span class="dim" id="logoUpMsg"></span></div></div>' +
      '<div class="form-footer">' +
      '<button class="btn btn-primary" type="submit">Lưu cấu hình</button>' +
      '<button class="btn ' + (isMaintenance(c) ? 'btn-maint-off' : 'btn-maint') + '" type="button" id="btnMaintenance">' +
      (isMaintenance(c) ? 'Tắt bảo trì hệ thống' : 'Bảo trì hệ thống') + '</button>' +
      '<span class="maint-status ' + (isMaintenance(c) ? 'on' : 'off') + '" id="maintStatus">' +
      (isMaintenance(c) ? 'Đang bật bảo trì' : 'Đang hoạt động bình thường') + '</span>' +
      '</div></form>' +
      '<div class="danger-zone"><div class="form-section-title">Vùng nguy hiểm (cần admin đã đăng nhập)</div>' +
      '<p class="dim">Không hoàn tác.</p><div class="btn-group">' +
      '<button type="button" class="btn btn-danger-solid" id="btnDelPosts">Xóa tất cả bài đăng</button>' +
      '<button type="button" class="btn btn-danger-solid" id="btnDelConfig">Reset cấu hình</button>' +
      '<button type="button" class="btn btn-danger-solid" id="btnDelImages">Xóa ảnh Drive folder</button>' +
      '</div></div></div>');

    bindHomeSort();
    el('cfgForm').onsubmit = function (e) {
      e.preventDefault();
      var fd = new FormData(e.target);
      var config = {};
      ['schoolName','logoUrl','headerSubtitle','footerSystemTitle','footerSystemText','address','mapLat','mapLng','phone','email','zalo','facebook','welcomeTitle','welcomeText','introHtml',
        'homeAppsLimit','galleryCount','homeNewsLimit','homeNoticeLimit','menuPostLimit','homePostLimit','driveFolderId','bannerUrl',
        'homeOrderIntro','homeOrderApps','homeOrderGallery','homeOrderNews','homeOrderNotice','homeOrderContact'
      ].forEach(function (k) { if (fd.has(k)) config[k] = fd.get(k); });
      for (var i = 1; i <= 12; i++) if (fd.has('gallery' + i)) config['gallery' + i] = fd.get('gallery' + i);
      ['showIntro','showApps','showGallery','showNews','showNotice','showContact'].forEach(function (k) {
        config[k] = fd.get(k) ? 'true' : 'false';
      });
      // Menu cho khối Tin mới nhất
      var newsMenus = fd.getAll ? fd.getAll('homeNewsMenu') : [];
      if (!newsMenus || !newsMenus.length) {
        newsMenus = [];
        $$('#homeNewsMenuGrid input[name="homeNewsMenu"]:checked').forEach(function (el) {
          newsMenus.push(el.value);
        });
      }
      config.homeNewsMenus = (newsMenus || []).map(function (x) { return String(x || '').trim(); }).filter(Boolean).join('||');
      api('saveConfig', { config: config }).then(function () {
        state.config = Object.assign({}, state.config, config);
        applyLogo(); paintSide(); paintFooterExtras(state.config); toast('Đã lưu cấu hình');
      }).catch(function (err) { toast(err.message); });
    };

    var btnMaint = el('btnMaintenance');
    if (btnMaint) btnMaint.onclick = function () {
      var on = isMaintenance(state.config);
      if (on) {
        if (!confirm('Tắt chế độ bảo trì và mở lại trang công khai?')) return;
        api('saveConfig', { config: { maintenanceMode: 'false' } }).then(function () {
          state.config = Object.assign({}, state.config, { maintenanceMode: 'false' });
          toast('Đã tắt bảo trì');
          renderConfig();
        }).catch(function (err) { toast(err.message); });
        return;
      }
      var currentMsg = String((state.config && state.config.maintenanceMessage) || '');
      var msg = prompt('Nhập nội dung thông báo bảo trì (hiển thị cho người dùng):', currentMsg);
      if (msg === null) return; // cancel
      msg = String(msg || '').trim();
      if (!msg) {
        msg = 'Hệ thống đang được nâng cấp / bảo trì. Vui lòng quay lại sau.';
      }
      if (!confirm('Bật bảo trì? Trang công khai sẽ chỉ hiện thông báo, không tải dữ liệu.')) return;
      api('saveConfig', { config: { maintenanceMode: 'true', maintenanceMessage: msg } }).then(function () {
        state.config = Object.assign({}, state.config, { maintenanceMode: 'true', maintenanceMessage: msg });
        toast('Đã bật bảo trì hệ thống');
        renderConfig();
      }).catch(function (err) { toast(err.message); });
    };

    var lf = el('logoFile');
    if (lf) lf.onchange = function () {
      var f = lf.files && lf.files[0]; if (!f) return;
      if (!/^image\//i.test(f.type || '') && !/\.ico$/i.test(f.name || '')) {
        setText('#logoUpMsg', 'Vui lòng chọn tệp hình ảnh PNG, JPG, WEBP hoặc ICO.');
        return;
      }
      // Hiển thị ảnh xem trước ngay tại trình duyệt, không phụ thuộc tốc độ/API Drive.
      var previewReader = new FileReader();
      previewReader.onload = function () {
        ['pub', 'side'].forEach(function (p) {
          var img = el(p + 'LogoImg'), svg = el(p + 'LogoSvg');
          if (!img) return;
          img.onerror = null;
          img.classList.remove('hidden');
          if (svg) svg.classList.add('hidden');
          img.src = String(previewReader.result || '');
        });
      };
      previewReader.readAsDataURL(f);
      setText('#logoUpMsg', 'Đang tải ảnh lên Drive…');
      uploadFileInput(f).then(function (res) {
        var uploadedUrl = res && (res.url || res.webViewLink || res.downloadUrl ||
          (res.fileId ? 'https://drive.google.com/file/d/' + res.fileId + '/view' : ''));
        if (!uploadedUrl) throw new Error('Drive đã nhận tệp nhưng API không trả về URL/fileId. Cần kiểm tra hàm uploadImage ở máy chủ.');
        var input = document.querySelector('#cfgForm input[name="logoUrl"]');
        if (input) input.value = uploadedUrl;
        state.config.logoUrl = uploadedUrl;
        applyLogo();
        setText('#logoUpMsg', 'Đã tải logo lên Drive và cập nhật xem trước. Bấm Lưu cấu hình để áp dụng lâu dài.');
      }).catch(function (err) {
        setText('#logoUpMsg', 'Không tải được logo lên Drive: ' + (err.message || 'Lỗi không xác định') + '. Ảnh xem trước tạm thời vẫn hiển thị.');
      });
    };
    // Mỗi thao tác nguy hiểm mở thẳng form đăng nhập xác nhận; không dùng alert/confirm trung gian.
    el('btnDelPosts').onclick = function () {
      confirmAdminReauth('deleteAllPosts', {}, 'Xác nhận xóa tất cả bài đăng', 'Đăng nhập bằng tài khoản ADMIN để xác nhận thao tác này.')
        .then(function (r) {
          if (!r) return;
          toast('Đã xóa ' + (r.deleted || 0) + ' bài đăng.');
          return api('bootstrap').then(function (d) { apply(d, true); renderConfig(); });
        }).catch(function (e) { toast(e.message); });
    };
    el('btnDelConfig').onclick = function () {
      confirmAdminReauth('resetConfig', {}, 'Xác nhận khôi phục cấu hình', 'Đăng nhập bằng tài khoản ADMIN để xác nhận khôi phục cấu hình mặc định.')
        .then(function (r) {
          if (!r) return;
          toast('Đã khôi phục cấu hình mặc định.');
          return api('bootstrap').then(function (d) { apply(d, true); renderConfig(); });
        }).catch(function (e) { toast(e.message); });
    };
    el('btnDelImages').onclick = function () {
      confirmAdminReauth('deleteAllDriveImages', {}, 'Xác nhận xóa ảnh Drive', 'Đăng nhập bằng tài khoản ADMIN để xác nhận. Tệp sẽ được chuyển vào thùng rác Google Drive.')
        .then(function (r) {
          if (!r) return;
          toast('Đã chuyển ' + (r.deleted || 0) + ' tệp vào thùng rác.');
        }).catch(function (e) { toast(e.message); });
    };
  }

  function openLogin() {
    show('#overlay'); setText('#loginErr', '');
    setTimeout(function () { var u = el('username'); if (u) u.focus(); }, 20);
  }
  function closeLogin() { hide('#overlay'); }

  function onLogin(e) {
    e.preventDefault();
    setText('#loginErr', '');
    var btn = el('loginBtn');
    var oldText = btn ? btn.textContent : 'Đăng nhập';
    if (btn) btn.textContent = 'Đang đăng nhập…';
    var issuedToken = '';
    api('login', {
      username: ((el('username') && el('username').value) || '').trim(),
      password: (el('password') && el('password').value) || ''
    }).then(function (d) {
      issuedToken = d.token || '';
      if (!issuedToken) throw new Error('Máy chủ không trả về phiên đăng nhập.');
      state.token = issuedToken;
      sessionStorage.setItem('school_token', issuedToken);
      state.user = d.user;
      // Chỉ đóng form sau khi dữ liệu quản trị tải thành công.
      return api('bootstrap');
    }).then(function (boot) {
      apply(boot, true);
      closeLogin();
      showWork();
      updatePublicAuthButton();
      toast('Đăng nhập thành công');
    }).catch(function (err) {
      if (issuedToken) {
        // Thu hồi phiên vừa cấp nếu bước bootstrap thất bại.
        api('logout').catch(function () {});
        sessionStorage.removeItem('school_token');
        state.token = ''; state.user = null; state.isAdmin = false;
      }
      setText('#loginErr', err.message || 'Đăng nhập không thành công.');
      if (el('password')) el('password').value = '';
    }).finally(function () {
      if (btn) btn.textContent = oldText || 'Đăng nhập';
    });
  }

  function onLogout() {
    api('logout').catch(function () {}).then(function () {
      sessionStorage.removeItem('school_token');
      state.token = ''; state.user = null; state.isAdmin = false;
      showPublic();
      updatePublicAuthButton();
      toast('Đã đăng xuất');
    });
  }

  function boot() {
    hide('#overlay');
    show('#publicApp');
    hide('#workApp');
    state.mode = 'public';

    // 1) Hiện NGAY từ cache máy (nếu có) — không chờ mạng
    var cached = loadPublicCache();
    if (cached) {
      apply(cached, false);
      if (isMaintenance(state.config)) {
        renderMaintenanceScreen(state.config);
      } else {
        clearMaintenanceChrome();
        paintPublicShell();
        var deep0 = readDeepPostId();
        if (deep0) openPublicPost(deep0);
        else if (!state.viewingPostId) renderPublicHome();
      }
    } else {
      setHtml('#publicMain',
        '<section class="hero"><div class="hero-content"><div class="badge">Đang tải…</div>' +
        '<h1>Cổng thông tin trường học</h1><p class="dim">Đang lấy dữ liệu…</p></div></section>');
    }

    function startPublic() {
      state.mode = 'public';
      api('publicBootstrap', {}).then(function (d) {
        apply(d, false);
        savePublicCache(d);
        if (state.mode !== 'public') return;
        if (isMaintenance(state.config)) {
          renderMaintenanceScreen(state.config);
          return;
        }
        clearMaintenanceChrome();
        paintPublicShell();
        // Đang xem bài / deep link: không đè trang chủ
        if (state.viewingPostId) return;
        var deepId = readDeepPostId();
        if (deepId) openPublicPost(deepId);
        else renderPublicHome();
      }).catch(function (e) {
        console.warn(e.message);
        if (cached) return; // đã có cache trên màn hình
        state.config = {
          schoolName: 'Cổng thông tin trường học',
          welcomeTitle: 'Cổng thông tin trường học',
          welcomeText: 'Không gian thông tin nhà trường.',
          address: '', phone: '', email: ''
        };
        clearMaintenanceChrome();
        paintPublicShell();
        if (!state.viewingPostId) renderPublicHome();
      });
    }

    if (state.token) {
      api('bootstrap').then(function (d) {
        apply(d, true); showWork();
      }).catch(function () {
        sessionStorage.removeItem('school_token');
        state.token = ''; state.user = null;
        startPublic();
      });
    } else startPublic();
  }

  var lf = el('loginForm');
  if (lf) lf.addEventListener('submit', onLogin);
  // btnLogin xử lý động trong updatePublicAuthButton()
  updatePublicAuthButton();
  on('btnCloseLogin', 'click', closeLogin);
  on('overlayBg', 'click', closeLogin);
  on('btnLogout', 'click', onLogout);
  on('btnBackPublic', 'click', function () { showPublic(); });
  on('pubHome', 'click', function (e) { e.preventDefault(); renderPublicHome(); });
  on('pubBurger', 'click', function () {
    var m = el('homeMnav'); if (m) m.classList.toggle('hidden');
  });
  function closeSide() {
    var s = el('side'); if (s) s.classList.remove('open');
    var ov = el('sideOverlay'); if (ov) ov.classList.remove('show');
  }
  on('sideClose', 'click', function (e) { if (e) e.preventDefault(); closeSide(); });
  on('sideToggle', 'click', function () {
    var s = el('side');
    if (!s) return;
    s.classList.toggle('open');
    var ov = el('sideOverlay');
    if (ov) ov.classList.toggle('show', s.classList.contains('open'));
  });
  // Overlay đóng sidebar (điện thoại)
  document.addEventListener('click', function (e) {
    var t = e.target;
    if (!t) return;
    if (t.id === 'sideOverlay' || (t.closest && t.closest('#sideOverlay'))) {
      var s = el('side');
      if (s) s.classList.remove('open');
      var ov = el('sideOverlay');
      if (ov) ov.classList.remove('show');
    }
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') closeLogin();
  });

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
