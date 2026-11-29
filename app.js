/**
 * Cổng thông tin — Public chuyên nghiệp + Workspace CRUD
 * - Menu HOME từ dữ liệu (không ép "Trang chủ")
 * - Bài viết gắn danh mục/menu → lọc theo menu
 * - Trang chủ: giới thiệu, tin mới, thông báo, liên hệ, ảnh hover/**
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
    // Điều hướng menu (public / sidebar / dashboard): không gắn spinner loading
    if (button.matches('[data-home], [data-side], [data-go]')) return;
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
    isAdmin: false, mode: 'public'
  };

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
  function cfgOn(key, defYes) {
    var v = state.config && state.config[key];
    if (v === undefined || v === null || v === '') return defYes !== false;
    return !(String(v) === '0' || String(v).toLowerCase() === 'false' || String(v) === 'OFF');
  }
  function cfgNum(key, def) {
    var n = Number(state.config && state.config[key]);
    return (isFinite(n) && n > 0) ? n : def;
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

  function applyLogo() {
    var url = (state.config && state.config.logoUrl) || '';
    ['pub', 'side'].forEach(function (p) {
      var img = el(p + 'LogoImg');
      var svg = el(p + 'LogoSvg');
      if (!img) return;
      if (url) {
        img.src = url;
        img.classList.remove('hidden');
        if (svg) svg.classList.add('hidden');
        img.onerror = function () {
          img.classList.add('hidden');
          if (svg) svg.classList.remove('hidden');
        };
      } else {
        img.classList.add('hidden');
        if (svg) svg.classList.remove('hidden');
      }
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

  function apply(d, withUser) {
    state.config = d.config || {};
    state.menus = (d.menus || []).filter(function (m) { return String(m.status) !== 'OFF'; });
    state.apps = dedupe(d.apps || []);
    state.posts = d.posts || [];
    state.categories = d.categories || defaultCategories();
    state.isAdmin = !!d.isAdmin;
    if (withUser) state.user = d.user || null;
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

  // Thử lần lượt các URL dự phòng; hết mới gắn no-img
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
    if (img.parentNode) img.parentNode.classList.add('no-img');
  };

  function imgTag(src, extraClass) {
    var list = imgFallbackList(src);
    if (!list.length) return '';
    var primary = list[0];
    var rest = list.slice(1);
    var cls = extraClass ? (' class="' + extraClass + '"') : '';
    var fb = rest.length ? ' data-fbs="' + esc(rest.join('|')) + '"' : '';
    return '<img' + cls + ' src="' + esc(primary) + '" alt="" loading="lazy" decoding="async"' + fb +
      ' onerror="window.__thumbFb&&window.__thumbFb(this)">';
  }

  function youtubeId(url) {
    if (!url) return '';
    var m = String(url).match(/(?:youtu\.be\/|v=|\/embed\/|shorts\/)([A-Za-z0-9_-]{6,})/);
    return m ? m[1] : '';
  }

  function isImageUrl(u) {
    u = String(u || '').trim();
    if (!u) return false;
    if (/\.(jpe?g|png|gif|webp|bmp|svg)(\?|#|$)/i.test(u)) return true;
    if (/lh3\.googleusercontent\.com|drive\.google\.com\/uc|googleusercontent\.com\/d\//i.test(u)) return true;
    if (/\/thumbnail\?id=/i.test(u)) return true;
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
    // Drive file → dùng preview
    var id = '';
    var m1 = url.match(/[?&]id=([a-zA-Z0-9_-]{10,})/);
    var m2 = url.match(/\/d\/([a-zA-Z0-9_-]{10,})/);
    var m3 = url.match(/\/file\/d\/([a-zA-Z0-9_-]{10,})/);
    if (m1) id = m1[1];
    else if (m2) id = m2[1];
    else if (m3) id = m3[1];
    var src = id
      ? 'https://drive.google.com/file/d/' + id + '/preview'
      : url;
    var label = title || 'Tài liệu PDF';
    return '<div class="media-pdf">' +
      '<div class="media-pdf-head"><span>📄 ' + esc(label) + '</span>' +
      '<a href="' + esc(url) + '" target="_blank" rel="noopener">Mở / tải xuống</a></div>' +
      '<iframe src="' + esc(src) + '" title="' + esc(label) + '" loading="lazy" allowfullscreen></iframe></div>';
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
      '<div class="media-embed-head"><span>🌐 ' + esc(label) + '</span></div>' +
      '<iframe class="media-embed-frame" title="' + esc(label) + '" ' +
      'sandbox="allow-scripts allow-same-origin allow-popups allow-forms allow-pointer-lock"></iframe></div>';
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

  function postCard(p) {
    // Ảnh minh họa: thử nhiều URL (gốc + Drive) — không cần đăng nhập
    var thumbSrc = String(p.thumbnailUrl || '').trim();
    // Nếu không có thumbnail, lấy ảnh đầu trong nội dung bài
    if (!thumbSrc && p.contentHtml) {
      var mImg = String(p.contentHtml).match(/src=["'](https?:[^"']+)["']/i);
      if (mImg) thumbSrc = mImg[1];
    }
    var thumb = thumbSrc
      ? '<div class="post-thumb">' + imgTag(thumbSrc) + '</div>'
      : '<div class="post-thumb no-img"></div>';
    return '<article class="post" data-post="' + esc(p.postId) + '">' + thumb +
      '<div class="post-body"><span class="tag">' + esc(p.category || 'Thông báo') + '</span>' +
      '<h3>' + esc(p.title) + '</h3><p>' + esc(p.summary || '') + '</p></div></article>';
  }

  function bindPostClicks(root) {
    $$((root || document) + ' [data-post]'.replace(/^ /, '')).length;
    var scope = root ? $(root) : document;
    if (!scope) return;
    $$('[data-post]', scope).forEach(function (node) {
      node.onclick = function () { openPublicPost(node.getAttribute('data-post')); };
    });
  }

  /* ===== PUBLIC ===== */
  function showPublic() {
    state.mode = 'public';
    show('#publicApp'); hide('#workApp');
    paintPublicShell();
    renderPublicHome();
    // Lấy lại danh sách bài công khai đầy đủ (không phụ thuộc bootstrap admin)
    api('publicBootstrap', {}).then(function (d) {
      if (state.mode !== 'public') return;
      // Giữ user/token nếu đang đăng nhập, chỉ cập nhật dữ liệu public
      state.config = d.config || state.config;
      state.menus = d.menus || state.menus;
      state.apps = d.apps || state.apps;
      state.categories = d.categories || state.categories;
      state.posts = d.posts || [];
      paintPublicShell();
      renderPublicHome();
    }).catch(function () { /* giữ dữ liệu cũ nếu lỗi mạng */ });
  }

  function paintPublicShell() {
    var cfg = state.config || {};
    var name = cfg.schoolName || 'Cổng thông tin trường học';
    document.title = name;
    setText('#pubSchool', name);
    setText('#fName', name);
    setText('#fAddr', cfg.address || 'Địa chỉ đơn vị');
    setText('#fContact', [cfg.phone && ('ĐT: ' + cfg.phone), cfg.email].filter(Boolean).join(' · ') || '—');
    applyLogo();

    // Logo click = trang chủ; nav hỗ trợ menu cấp 2–3
    var all = homeMenus();
    function kids(pid) {
      return all.filter(function (m) { return String(m.parentId || '') === String(pid || ''); });
    }
    function navItem(m) {
      var sub = kids(m.menuId);
      if (!sub.length) {
        return '<button type="button" class="nav-item" data-home="' + esc(m.menuId) + '"><span>' + icon(m.icon) + '</span> ' + esc(m.title) + '</button>';
      }
      return '<div class="nav-drop">' +
        '<button type="button" class="nav-item nav-drop-btn" data-home="' + esc(m.menuId) + '"><span>' + icon(m.icon) + '</span> ' + esc(m.title) + ' <span class="caret">▾</span></button>' +
        '<div class="nav-drop-menu">' + sub.map(function (c) {
          var sub2 = kids(c.menuId);
          if (!sub2.length) {
            return '<button type="button" class="nav-sub" data-home="' + esc(c.menuId) + '">' + esc(c.title) + '</button>';
          }
          return '<div class="nav-drop nested">' +
            '<button type="button" class="nav-sub nav-drop-btn" data-home="' + esc(c.menuId) + '">' + esc(c.title) + ' ▸</button>' +
            '<div class="nav-drop-menu">' + sub2.map(function (g) {
              return '<button type="button" class="nav-sub" data-home="' + esc(g.menuId) + '">' + esc(g.title) + '</button>';
            }).join('') + '</div></div>';
        }).join('') + '</div></div>';
    }
    var roots = kids('');
    var html = roots.map(navItem).join('');
    setHtml('#homeNav', html || '');
    setHtml('#homeMnav', html || '');
    $$('#homeNav [data-home], #homeMnav [data-home]').forEach(function (b) {
      b.onclick = function (e) {
        // Nếu có menu con và bấm vào nút cha trên mobile: toggle
        var drop = b.closest('.nav-drop');
        if (drop && b.classList.contains('nav-drop-btn') && window.matchMedia('(max-width: 800px)').matches) {
          var open = drop.classList.contains('open');
          $$('#homeNav .nav-drop, #homeMnav .nav-drop').forEach(function (d) { d.classList.remove('open'); });
          if (!open) drop.classList.add('open');
          // vẫn điều hướng theo menu cha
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
    // Nội dung theo danh mục = tên menu
    var list = postsByCategory(m.title);
    var body = list.length
      ? '<div class="post-grid">' + list.map(postCard).join('') + '</div>'
      : '<div class="empty">Chưa có bài trong mục “' + esc(m.title) + '”. Admin hãy đăng bài và chọn đúng danh mục.</div>';
    setHtml('#publicMain',
      '<div class="page-head"><button type="button" class="btn btn-outline btn-sm" id="backHome">← Trang chủ</button>' +
      '<h1>' + esc(m.title) + '</h1></div>' + body);
    var bh = el('backHome');
    if (bh) bh.onclick = renderPublicHome;
    bindPostClicks('#publicMain');
  }

  function renderPublicHome() {
    var cfg = state.config || {};
    // Chỉ bài đã xuất bản (tránh nhầm bản nháp khi admin vừa bootstrap)
    var posts = (state.posts || []).filter(function (p) {
      var st = String(p.status || 'PUBLISHED').toUpperCase();
      return st === 'PUBLISHED' || st === '';
    });
    var news = posts.filter(function (p) {
      var c = String(p.category || '').toLowerCase();
      return c.indexOf('thông báo') < 0 && c.indexOf('thong bao') < 0;
    });
    var notices = posts.filter(function (p) {
      var c = String(p.category || '').toLowerCase();
      return c.indexOf('thông báo') >= 0 || c.indexOf('thong bao') >= 0;
    });
    if (!news.length && posts.length) news = posts.slice(0);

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
          var letter = (a.title || 'A').charAt(0).toUpperCase();
          return '<a class="card hover-lift" href="' + esc(a.url) + '" target="_blank" rel="noopener">' +
            '<span class="badge-ico" style="background:' + color(a.title) + '">' + esc(letter) + '</span>' +
            '<span><b>' + esc(a.title) + '</b><small>' + esc(a.category || 'Ứng dụng') + '</small></span></a>';
        }).join('')
      : '';

    // Giới hạn theo cấu hình admin (Cấu hình & ảnh → Số tin mới nhất / Số thông báo)
    news = news.slice(0, maxNews);
    notices = notices.slice(0, maxNotice);

    var galleryHtml = gallery.length
      ? '<section class="sec"><div class="sec-h"><h2>Hình ảnh nhà trường</h2></div>' +
        '<div class="gallery">' + gallery.map(function (src) {
          return '<div class="gallery-item hover-zoom"><img src="' + esc(publicImgSrc(src)) + '" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.parentNode.classList.add(\'no-img\')"></div>';
        }).join('') + '</div></section>'
      : '';

    var newsHtml = news.length
      ? '<div class="post-grid">' + news.map(postCard).join('') + '</div>'
      : '<div class="empty">Chưa có tin mới.</div>';

    var noticeHtml = notices.length
      ? '<ul class="notice-list">' + notices.map(function (p) {
          return '<li data-post="' + esc(p.postId) + '"><span class="tag">' + esc(p.category || 'Thông báo') + '</span> ' +
            '<b>' + esc(p.title) + '</b><span class="dim"> — ' + esc(p.summary || '') + '</span></li>';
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
    bindPostClicks('#publicMain');
    $$('#publicMain .notice-list [data-post]').forEach(function (li) {
      li.style.cursor = 'pointer';
      li.onclick = function () { openPublicPost(li.getAttribute('data-post')); };
    });
  }

  function openPublicPost(id) {
    function view(p) {
      if (!p) return toast('Không tìm thấy bài viết');
      var html = p.contentHtml || '';
      // Chuẩn hóa URL Drive trong bài (giống logic bản gốc + referrerpolicy)
      html = html.replace(/src=(["'])(https?:[^"']+)\1/gi, function (_, q, u) {
        return 'src=' + q + publicImgSrc(u) + q;
      });
      html = html.replace(/<img\b/gi, '<img referrerpolicy="no-referrer" ');
      var dt = (p.publishedAt || p.createdAt || '').toString().slice(0, 10);
      setHtml('#publicMain',
        '<article class="panel article">' +
        '<span class="tag">' + esc(p.category || 'Thông báo') + '</span>' +
        '<h1>' + esc(p.title) + '</h1>' +
        '<p class="dim">' + esc(p.summary || '') + (dt ? ' · ' + esc(dt) : '') + '</p>' +
        (p.thumbnailUrl ? '<div class="article-hero"><img src="' + esc(publicImgSrc(p.thumbnailUrl)) + '" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.parentNode.classList.add(\'no-img\')"></div>' : '') +
        '<div class="article-body">' + html + '</div>' +
        '<p style="margin-top:18px"><button type="button" class="btn btn-outline" id="backPub">← Về trang chủ</button></p></article>');
      activateHtmlEmbeds(el('publicMain') || document);
      preloadContentImages(el('publicMain'));
      var b = el('backPub');
      if (b) b.onclick = renderPublicHome;
    }
    var p = state.posts.find(function (x) { return x.postId === id; });
    // Có đủ nội dung trong bộ nhớ → xem ngay; không thì gọi API (public không cần login)
    if (p && p.contentHtml) return view(p);
    var action = state.token ? 'getPost' : 'publicGetPost';
    api(action, { postId: id }).then(view).catch(function (e) {
      if (p) return view(p); // fallback: tóm tắt nếu API lỗi
      toast(e.message || 'Không tìm thấy bài viết');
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
      function draw(filter, fromD, toD) {
        var q = (filter || '').toLowerCase().trim();
        fromD = fromD || '';
        toD = toD || '';
        var list = posts.filter(function (p) {
          var dt = (p.publishedAt || p.createdAt || p.updatedAt || '').toString().slice(0, 10);
          if (fromD && dt && dt < fromD) return false;
          if (toD && dt && dt > toD) return false;
          if (!q) return true;
          return (p.title + ' ' + p.category + ' ' + (p.summary || '')).toLowerCase().indexOf(q) >= 0;
        });
        var rows = list.map(function (p) {
          var dt = (p.publishedAt || p.createdAt || p.updatedAt || '').toString().slice(0, 10);
          return '<tr><td><b>' + esc(p.title) + '</b><div class="dim" style="font-size:11px">' +
            esc(p.category || '') + ' · ' + esc(p.status || '') + ' · ' + esc(dt || '—') + '</div></td>' +
            '<td class="actions"><span class="btn-group">' +
            '<button type="button" class="btn-sm" data-edit="' + esc(p.postId) + '">Sửa</button>' +
            '<button type="button" class="btn-sm btn-danger" data-del="' + esc(p.postId) + '">Xóa</button></span></td></tr>';
        }).join('');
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
          '<p class="dim" style="margin-top:10px">Lọc theo từ khóa và khoảng ngày đăng.</p></div>');
        el('btnNewPost').onclick = function () { renderPostForm(null); };
        function rerun() {
          draw(
            (el('postSearch') && el('postSearch').value) || '',
            (el('dateFrom') && el('dateFrom').value) || '',
            (el('dateTo') && el('dateTo').value) || ''
          );
        }
        var se = el('postSearch');
        if (se) se.onkeydown = function (ev) { if (ev.key === 'Enter') rerun(); };
        var bf = el('btnFilterDate');
        if (bf) bf.onclick = rerun;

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
      draw('');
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
    try {
      if (post.contentHtml) {
        var tmp = String(post.contentHtml);
        var mm;
        // Ảnh media-img
        var reImg = /<p class="media-img">[\s\S]*?<img[^>]+src=["'](https?:[^"']+)["'][^>]*>[\s\S]*?<\/p>/gi;
        while ((mm = reImg.exec(tmp))) {
          if (extraImgs.indexOf(mm[1]) < 0) extraImgs.push(mm[1]);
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
      '<span class="dim" id="upMsg"></span></div></div></div>' +

      '<div class="form-section">' +
      '<div class="form-section-title">PDF đính kèm (nhúng xem trong bài)</div>' +
      '<div class="img-block">' +
      '<div class="img-block-head"><b>File PDF</b><span class="dim">Upload hoặc dán link Drive/PDF</span></div>' +
      '<div id="pdfList" class="img-list"></div>' +
      '<div class="btn-group img-actions">' +
      '<button type="button" class="btn btn-outline" id="btnAddPdfUrl">+ Thêm URL PDF</button>' +
      '<label class="btn btn-outline file-btn">Upload PDF<input type="file" id="postPdfFile" accept="application/pdf,.pdf" hidden multiple></label>' +
      '<span class="dim" id="upPdfMsg"></span></div></div></div>' +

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

    var imgUrls = extraImgs.slice();
    var pdfItems = extraPdfs.slice(); // {url, title}
    var htmlItems = extraHtmlFiles.slice(); // {name, html}

    function renderImgList() {
      var box = el('imgList');
      if (!box) return;
      if (!imgUrls.length) {
        box.innerHTML = '<p class="dim empty-imgs">Chưa có ảnh trong bài.</p>';
        return;
      }
      box.innerHTML = imgUrls.map(function (u, i) {
        return '<div class="img-row">' +
          '<img src="' + esc(fixDriveUrl(u)) + '" alt="" onerror="this.style.opacity=.25">' +
          '<input type="text" value="' + esc(u) + '" data-i="' + i + '">' +
          '<button type="button" class="btn-sm btn-danger" data-rm="' + i + '">Xóa</button></div>';
      }).join('');
      $$('#imgList [data-rm]').forEach(function (b) {
        b.onclick = function () {
          imgUrls.splice(Number(b.getAttribute('data-rm')), 1);
          renderImgList();
        };
      });
      $$('#imgList input[data-i]').forEach(function (inp) {
        inp.onchange = function () { imgUrls[Number(inp.getAttribute('data-i'))] = inp.value.trim(); };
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
        return '<div class="img-row pdf-row">' +
          '<span class="pdf-icon">📄</span>' +
          '<input type="text" value="' + esc(it.url) + '" data-pdf-i="' + i + '" placeholder="URL PDF">' +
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
      if (u) { imgUrls.push(u.trim()); renderImgList(); }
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
            imgUrls.push(url);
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
      var u = prompt('Dán URL PDF hoặc link Google Drive:');
      if (u) { pdfItems.push({ url: u.trim(), title: 'Tài liệu PDF' }); renderPdfList(); }
    };
    el('postPdfFile').onchange = function () {
      var files = Array.prototype.slice.call(el('postPdfFile').files || []);
      if (!files.length) return;
      setText('#upPdfMsg', 'Đang tải ' + files.length + ' PDF…');
      var chain = Promise.resolve();
      files.forEach(function (f) {
        chain = chain.then(function () {
          return uploadFileInput(f).then(function (res) {
            var url = res.url || fixDriveUrl(res.fileId || '');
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
        imgUrls[Number(inp.getAttribute('data-i'))] = inp.value.trim();
      });
      $$('#pdfList input[data-pdf-i]').forEach(function (inp) {
        var i = Number(inp.getAttribute('data-pdf-i'));
        if (pdfItems[i]) pdfItems[i].url = inp.value.trim();
      });
      imgUrls = imgUrls.filter(Boolean).map(fixDriveUrl);
      pdfItems = pdfItems.filter(function (it) { return it && it.url; });

      // Nội dung: text (có auto-link + auto-img) + video trước, media cuối
      var body = buildContentHtml(fd.bodyText, '', fd.videoUrl);
      var mediaHtml = imgUrls.map(function (u) {
        return '<p class="media-img"><img src="' + esc(u) + '" alt="" loading="lazy"></p>';
      }).join('');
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
      if (fd.thumbnailUrl) fd.thumbnailUrl = publicImgSrc(fd.thumbnailUrl);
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
        return '<tr><td><b>' + esc(a.title) + '</b><div class="dim" style="font-size:11px">' + esc(a.url) + '</div></td>' +
          '<td class="actions"><button type="button" class="btn-sm" data-edit="' + esc(a.appId) + '">Sửa</button> ' +
          '<button type="button" class="btn-sm btn-danger" data-del="' + esc(a.appId) + '">Xóa</button></td></tr>';
      }).join('');
      setHtml('#workMain',
        '<div class="panel"><div class="toolbar"><h3 style="margin:0">Ứng dụng</h3>' +
        '<button type="button" class="btn btn-primary" id="btnNewApp">+ Thêm</button></div>' +
        '<div class="table-wrap"><table class="table"><thead><tr><th>Ứng dụng</th><th></th></tr></thead><tbody>' +
        (rows || '<tr><td colspan="2">Chưa có</td></tr>') + '</tbody></table></div>' +
        '<div id="appFormBox" class="hidden" style="margin-top:14px"></div></div>');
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
    box.innerHTML = '<form class="form" id="appForm">' +
      '<input type="hidden" name="appId" value="' + esc(app.appId || '') + '">' +
      field('Tên', 'title', app.title) + field('URL', 'url', app.url, 'url') +
      field('Nhóm', 'category', app.category || 'Chung') + field('Thứ tự', 'sortOrder', app.sortOrder || 10, 'number') +
      '<label class="span2"><button class="btn btn-primary" type="submit">Lưu</button></label></form>';
    el('appForm').onsubmit = function (e) {
      e.preventDefault();
      var d = Object.fromEntries(new FormData(e.target));
      if (!d.appId) delete d.appId;
      api('saveApp', d).then(function () { toast('Đã lưu'); renderAppsCrud(); })
        .catch(function (err) { toast(err.message); });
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
      api('saveMenu', d).then(function () {
        toast('Đã lưu');
        listCache.menus = null; listCache.menusAt = 0;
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
      field('Địa chỉ', 'address', c.address) +
      field('Điện thoại', 'phone', c.phone) +
      field('Email', 'email', c.email) +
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
      '<div class="form-section"><div class="form-section-title">Số lượng hiển thị</div><div class="form-grid-2">' +
      field('Số ứng dụng', 'homeAppsLimit', c.homeAppsLimit || '12', 'number') +
      field('Số ảnh gallery', 'galleryCount', String(gCount), 'number') +
      field('Số tin mới nhất', 'homeNewsLimit', c.homeNewsLimit || '6', 'number') +
      field('Số thông báo', 'homeNoticeLimit', c.homeNoticeLimit || '5', 'number') +
      field('Số tin API', 'homePostLimit', c.homePostLimit || '100', 'number') +
      field('ID thư mục Drive', 'driveFolderId', c.driveFolderId) +
      '</div></div>' +
      '<div class="form-section"><div class="form-section-title">Banner & gallery URL</div><div class="form-grid-2">' +
      field('Banner hero (URL)', 'bannerUrl', c.bannerUrl, 'url') + galFields +
      '</div><div class="btn-group" style="margin-top:10px">' +
      '<label class="btn btn-outline file-btn">Tải logo<input type="file" id="logoFile" accept="image/*" hidden></label>' +
      '<span class="dim" id="logoUpMsg"></span></div></div>' +
      '<div class="form-footer"><button class="btn btn-primary" type="submit">Lưu cấu hình</button></div></form>' +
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
      ['schoolName','logoUrl','address','phone','email','welcomeTitle','welcomeText','introHtml',
        'homeAppsLimit','galleryCount','homeNewsLimit','homeNoticeLimit','homePostLimit','driveFolderId','bannerUrl',
        'homeOrderIntro','homeOrderApps','homeOrderGallery','homeOrderNews','homeOrderNotice','homeOrderContact'
      ].forEach(function (k) { if (fd.has(k)) config[k] = fd.get(k); });
      for (var i = 1; i <= 12; i++) if (fd.has('gallery' + i)) config['gallery' + i] = fd.get('gallery' + i);
      ['showIntro','showApps','showGallery','showNews','showNotice','showContact'].forEach(function (k) {
        config[k] = fd.get(k) ? 'true' : 'false';
      });
      api('saveConfig', { config: config }).then(function () {
        state.config = Object.assign({}, state.config, config);
        applyLogo(); paintSide(); toast('Đã lưu cấu hình');
      }).catch(function (err) { toast(err.message); });
    };
    var lf = el('logoFile');
    if (lf) lf.onchange = function () {
      var f = lf.files && lf.files[0]; if (!f) return;
      setText('#logoUpMsg', 'Đang tải…');
      uploadFileInput(f).then(function (res) {
        var input = document.querySelector('#cfgForm input[name="logoUrl"]');
        if (input) input.value = res.url;
        state.config.logoUrl = res.url; applyLogo();
        setText('#logoUpMsg', 'OK — bấm Lưu cấu hình');
      }).catch(function (err) { setText('#logoUpMsg', err.message); });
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
      showPublic(); toast('Đã đăng xuất');
    });
  }

  function boot() {
    hide('#overlay');
    // Hiện khung trang chủ ngay (tránh chờ API lâu)
    show('#publicApp');
    hide('#workApp');
    setHtml('#publicMain',
      '<section class="hero"><div class="hero-content"><div class="badge">Đang tải…</div>' +
      '<h1>Cổng thông tin trường học</h1><p class="dim">Đang lấy dữ liệu…</p></div></section>');

    function startPublic() {
      api('publicBootstrap', {}).then(function (d) {
        apply(d, false); showPublic();
      }).catch(function (e) {
        console.warn(e.message);
        state.config = {
          schoolName: 'Cổng thông tin trường học',
          welcomeTitle: 'Cổng thông tin trường học',
          welcomeText: 'Không gian thông tin nhà trường.',
          address: '', phone: '', email: ''
        };
        showPublic();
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
  on('btnLogin', 'click', openLogin);
  on('btnCloseLogin', 'click', closeLogin);
  on('overlayBg', 'click', closeLogin);
  on('btnLogout', 'click', onLogout);
  on('btnBackPublic', 'click', function () { showPublic(); });
  on('pubHome', 'click', function (e) { e.preventDefault(); renderPublicHome(); });
  on('pubBurger', 'click', function () {
    var m = el('homeMnav'); if (m) m.classList.toggle('hidden');
  });
  on('sideToggle', 'click', function () {
    var s = el('side'); if (s) s.classList.toggle('open');
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') closeLogin();
  });

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();

 * - Load: hiện khung ngay, dữ liệu đổ sau (không trắng lâu)
 */
(function () {
  'use strict';

  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function el(id) { return document.getElementById(id); }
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
    // Điều hướng menu (public / sidebar / dashboard): không gắn spinner loading
    if (button.matches('[data-home], [data-side], [data-go]')) return;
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
    isAdmin: false, mode: 'public'
  };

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
  function cfgOn(key, defYes) {
    var v = state.config && state.config[key];
    if (v === undefined || v === null || v === '') return defYes !== false;
    return !(String(v) === '0' || String(v).toLowerCase() === 'false' || String(v) === 'OFF');
  }
  function cfgNum(key, def) {
    var n = Number(state.config && state.config[key]);
    return (isFinite(n) && n > 0) ? n : def;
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

  function applyLogo() {
    var url = (state.config && state.config.logoUrl) || '';
    ['pub', 'side'].forEach(function (p) {
      var img = el(p + 'LogoImg');
      var svg = el(p + 'LogoSvg');
      if (!img) return;
      if (url) {
        img.src = url;
        img.classList.remove('hidden');
        if (svg) svg.classList.add('hidden');
        img.onerror = function () {
          img.classList.add('hidden');
          if (svg) svg.classList.remove('hidden');
        };
      } else {
        img.classList.add('hidden');
        if (svg) svg.classList.remove('hidden');
      }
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

  function apply(d, withUser) {
    state.config = d.config || {};
    state.menus = (d.menus || []).filter(function (m) { return String(m.status) !== 'OFF'; });
    state.apps = dedupe(d.apps || []);
    state.posts = d.posts || [];
    state.categories = d.categories || defaultCategories();
    state.isAdmin = !!d.isAdmin;
    if (withUser) state.user = d.user || null;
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

  // Thử lần lượt các URL dự phòng; hết mới gắn no-img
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
    if (img.parentNode) img.parentNode.classList.add('no-img');
  };

  function imgTag(src, extraClass) {
    var list = imgFallbackList(src);
    if (!list.length) return '';
    var primary = list[0];
    var rest = list.slice(1);
    var cls = extraClass ? (' class="' + extraClass + '"') : '';
    var fb = rest.length ? ' data-fbs="' + esc(rest.join('|')) + '"' : '';
    return '<img' + cls + ' src="' + esc(primary) + '" alt="" loading="lazy" decoding="async"' + fb +
      ' onerror="window.__thumbFb&&window.__thumbFb(this)">';
  }

  function youtubeId(url) {
    if (!url) return '';
    var m = String(url).match(/(?:youtu\.be\/|v=|\/embed\/|shorts\/)([A-Za-z0-9_-]{6,})/);
    return m ? m[1] : '';
  }

  function isImageUrl(u) {
    u = String(u || '').trim();
    if (!u) return false;
    if (/\.(jpe?g|png|gif|webp|bmp|svg)(\?|#|$)/i.test(u)) return true;
    if (/lh3\.googleusercontent\.com|drive\.google\.com\/uc|googleusercontent\.com\/d\//i.test(u)) return true;
    if (/\/thumbnail\?id=/i.test(u)) return true;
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
    // Drive file → dùng preview
    var id = '';
    var m1 = url.match(/[?&]id=([a-zA-Z0-9_-]{10,})/);
    var m2 = url.match(/\/d\/([a-zA-Z0-9_-]{10,})/);
    var m3 = url.match(/\/file\/d\/([a-zA-Z0-9_-]{10,})/);
    if (m1) id = m1[1];
    else if (m2) id = m2[1];
    else if (m3) id = m3[1];
    var src = id
      ? 'https://drive.google.com/file/d/' + id + '/preview'
      : url;
    var label = title || 'Tài liệu PDF';
    return '<div class="media-pdf">' +
      '<div class="media-pdf-head"><span>📄 ' + esc(label) + '</span>' +
      '<a href="' + esc(url) + '" target="_blank" rel="noopener">Mở / tải xuống</a></div>' +
      '<iframe src="' + esc(src) + '" title="' + esc(label) + '" loading="lazy" allowfullscreen></iframe></div>';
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
      '<div class="media-embed-head"><span>🌐 ' + esc(label) + '</span></div>' +
      '<iframe class="media-embed-frame" title="' + esc(label) + '" ' +
      'sandbox="allow-scripts allow-same-origin allow-popups allow-forms allow-pointer-lock"></iframe></div>';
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

  function postCard(p) {
    // Ảnh minh họa: thử nhiều URL (gốc + Drive) — không cần đăng nhập
    var thumbSrc = String(p.thumbnailUrl || '').trim();
    // Nếu không có thumbnail, lấy ảnh đầu trong nội dung bài
    if (!thumbSrc && p.contentHtml) {
      var mImg = String(p.contentHtml).match(/src=["'](https?:[^"']+)["']/i);
      if (mImg) thumbSrc = mImg[1];
    }
    var thumb = thumbSrc
      ? '<div class="post-thumb">' + imgTag(thumbSrc) + '</div>'
      : '<div class="post-thumb no-img"></div>';
    return '<article class="post" data-post="' + esc(p.postId) + '">' + thumb +
      '<div class="post-body"><span class="tag">' + esc(p.category || 'Thông báo') + '</span>' +
      '<h3>' + esc(p.title) + '</h3><p>' + esc(p.summary || '') + '</p></div></article>';
  }

  function bindPostClicks(root) {
    $$((root || document) + ' [data-post]'.replace(/^ /, '')).length;
    var scope = root ? $(root) : document;
    if (!scope) return;
    $$('[data-post]', scope).forEach(function (node) {
      node.onclick = function () { openPublicPost(node.getAttribute('data-post')); };
    });
  }

  /* ===== PUBLIC ===== */
  function showPublic() {
    state.mode = 'public';
    show('#publicApp'); hide('#workApp');
    paintPublicShell();
    renderPublicHome();
    // Lấy lại danh sách bài công khai đầy đủ (không phụ thuộc bootstrap admin)
    api('publicBootstrap', {}).then(function (d) {
      if (state.mode !== 'public') return;
      // Giữ user/token nếu đang đăng nhập, chỉ cập nhật dữ liệu public
      state.config = d.config || state.config;
      state.menus = d.menus || state.menus;
      state.apps = d.apps || state.apps;
      state.categories = d.categories || state.categories;
      state.posts = d.posts || [];
      paintPublicShell();
      renderPublicHome();
    }).catch(function () { /* giữ dữ liệu cũ nếu lỗi mạng */ });
  }

  function paintPublicShell() {
    var cfg = state.config || {};
    var name = cfg.schoolName || 'Cổng thông tin trường học';
    document.title = name;
    setText('#pubSchool', name);
    setText('#fName', name);
    setText('#fAddr', cfg.address || 'Địa chỉ đơn vị');
    setText('#fContact', [cfg.phone && ('ĐT: ' + cfg.phone), cfg.email].filter(Boolean).join(' · ') || '—');
    applyLogo();

    // Logo click = trang chủ; nav hỗ trợ menu cấp 2–3
    var all = homeMenus();
    function kids(pid) {
      return all.filter(function (m) { return String(m.parentId || '') === String(pid || ''); });
    }
    function navItem(m) {
      var sub = kids(m.menuId);
      if (!sub.length) {
        return '<button type="button" class="nav-item" data-home="' + esc(m.menuId) + '"><span>' + icon(m.icon) + '</span> ' + esc(m.title) + '</button>';
      }
      return '<div class="nav-drop">' +
        '<button type="button" class="nav-item nav-drop-btn" data-home="' + esc(m.menuId) + '"><span>' + icon(m.icon) + '</span> ' + esc(m.title) + ' <span class="caret">▾</span></button>' +
        '<div class="nav-drop-menu">' + sub.map(function (c) {
          var sub2 = kids(c.menuId);
          if (!sub2.length) {
            return '<button type="button" class="nav-sub" data-home="' + esc(c.menuId) + '">' + esc(c.title) + '</button>';
          }
          return '<div class="nav-drop nested">' +
            '<button type="button" class="nav-sub nav-drop-btn" data-home="' + esc(c.menuId) + '">' + esc(c.title) + ' ▸</button>' +
            '<div class="nav-drop-menu">' + sub2.map(function (g) {
              return '<button type="button" class="nav-sub" data-home="' + esc(g.menuId) + '">' + esc(g.title) + '</button>';
            }).join('') + '</div></div>';
        }).join('') + '</div></div>';
    }
    var roots = kids('');
    var html = roots.map(navItem).join('');
    setHtml('#homeNav', html || '');
    setHtml('#homeMnav', html || '');
    $$('#homeNav [data-home], #homeMnav [data-home]').forEach(function (b) {
      b.onclick = function (e) {
        // Nếu có menu con và bấm vào nút cha trên mobile: toggle
        var drop = b.closest('.nav-drop');
        if (drop && b.classList.contains('nav-drop-btn') && window.matchMedia('(max-width: 800px)').matches) {
          var open = drop.classList.contains('open');
          $$('#homeNav .nav-drop, #homeMnav .nav-drop').forEach(function (d) { d.classList.remove('open'); });
          if (!open) drop.classList.add('open');
          // vẫn điều hướng theo menu cha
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
    // Nội dung theo danh mục = tên menu
    var list = postsByCategory(m.title);
    var body = list.length
      ? '<div class="post-grid">' + list.map(postCard).join('') + '</div>'
      : '<div class="empty">Chưa có bài trong mục “' + esc(m.title) + '”. Admin hãy đăng bài và chọn đúng danh mục.</div>';
    setHtml('#publicMain',
      '<div class="page-head"><button type="button" class="btn btn-outline btn-sm" id="backHome">← Trang chủ</button>' +
      '<h1>' + esc(m.title) + '</h1></div>' + body);
    var bh = el('backHome');
    if (bh) bh.onclick = renderPublicHome;
    bindPostClicks('#publicMain');
  }

  function renderPublicHome() {
    var cfg = state.config || {};
    // Chỉ bài đã xuất bản (tránh nhầm bản nháp khi admin vừa bootstrap)
    var posts = (state.posts || []).filter(function (p) {
      var st = String(p.status || 'PUBLISHED').toUpperCase();
      return st === 'PUBLISHED' || st === '';
    });
    var news = posts.filter(function (p) {
      var c = String(p.category || '').toLowerCase();
      return c.indexOf('thông báo') < 0 && c.indexOf('thong bao') < 0;
    });
    var notices = posts.filter(function (p) {
      var c = String(p.category || '').toLowerCase();
      return c.indexOf('thông báo') >= 0 || c.indexOf('thong bao') >= 0;
    });
    if (!news.length && posts.length) news = posts.slice(0);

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
          var letter = (a.title || 'A').charAt(0).toUpperCase();
          return '<a class="card hover-lift" href="' + esc(a.url) + '" target="_blank" rel="noopener">' +
            '<span class="badge-ico" style="background:' + color(a.title) + '">' + esc(letter) + '</span>' +
            '<span><b>' + esc(a.title) + '</b><small>' + esc(a.category || 'Ứng dụng') + '</small></span></a>';
        }).join('')
      : '';

    // Giới hạn theo cấu hình admin (Cấu hình & ảnh → Số tin mới nhất / Số thông báo)
    news = news.slice(0, maxNews);
    notices = notices.slice(0, maxNotice);

    var galleryHtml = gallery.length
      ? '<section class="sec"><div class="sec-h"><h2>Hình ảnh nhà trường</h2></div>' +
        '<div class="gallery">' + gallery.map(function (src) {
          return '<div class="gallery-item hover-zoom"><img src="' + esc(publicImgSrc(src)) + '" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.parentNode.classList.add(\'no-img\')"></div>';
        }).join('') + '</div></section>'
      : '';

    var newsHtml = news.length
      ? '<div class="post-grid">' + news.map(postCard).join('') + '</div>'
      : '<div class="empty">Chưa có tin mới.</div>';

    var noticeHtml = notices.length
      ? '<ul class="notice-list">' + notices.map(function (p) {
          return '<li data-post="' + esc(p.postId) + '"><span class="tag">' + esc(p.category || 'Thông báo') + '</span> ' +
            '<b>' + esc(p.title) + '</b><span class="dim"> — ' + esc(p.summary || '') + '</span></li>';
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
    bindPostClicks('#publicMain');
    $$('#publicMain .notice-list [data-post]').forEach(function (li) {
      li.style.cursor = 'pointer';
      li.onclick = function () { openPublicPost(li.getAttribute('data-post')); };
    });
  }

  function openPublicPost(id) {
    function view(p) {
      if (!p) return toast('Không tìm thấy bài viết');
      var html = p.contentHtml || '';
      // Chuẩn hóa URL Drive trong bài (giống logic bản gốc + referrerpolicy)
      html = html.replace(/src=(["'])(https?:[^"']+)\1/gi, function (_, q, u) {
        return 'src=' + q + publicImgSrc(u) + q;
      });
      html = html.replace(/<img\b/gi, '<img referrerpolicy="no-referrer" ');
      var dt = (p.publishedAt || p.createdAt || '').toString().slice(0, 10);
      setHtml('#publicMain',
        '<article class="panel article">' +
        '<span class="tag">' + esc(p.category || 'Thông báo') + '</span>' +
        '<h1>' + esc(p.title) + '</h1>' +
        '<p class="dim">' + esc(p.summary || '') + (dt ? ' · ' + esc(dt) : '') + '</p>' +
        (p.thumbnailUrl ? '<div class="article-hero"><img src="' + esc(publicImgSrc(p.thumbnailUrl)) + '" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.parentNode.classList.add(\'no-img\')"></div>' : '') +
        '<div class="article-body">' + html + '</div>' +
        '<p style="margin-top:18px"><button type="button" class="btn btn-outline" id="backPub">← Về trang chủ</button></p></article>');
      activateHtmlEmbeds(el('publicMain') || document);
      preloadContentImages(el('publicMain'));
      var b = el('backPub');
      if (b) b.onclick = renderPublicHome;
    }
    var p = state.posts.find(function (x) { return x.postId === id; });
    // Có đủ nội dung trong bộ nhớ → xem ngay; không thì gọi API (public không cần login)
    if (p && p.contentHtml) return view(p);
    var action = state.token ? 'getPost' : 'publicGetPost';
    api(action, { postId: id }).then(view).catch(function (e) {
      if (p) return view(p); // fallback: tóm tắt nếu API lỗi
      toast(e.message || 'Không tìm thấy bài viết');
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
      function draw(filter, fromD, toD) {
        var q = (filter || '').toLowerCase().trim();
        fromD = fromD || '';
        toD = toD || '';
        var list = posts.filter(function (p) {
          var dt = (p.publishedAt || p.createdAt || p.updatedAt || '').toString().slice(0, 10);
          if (fromD && dt && dt < fromD) return false;
          if (toD && dt && dt > toD) return false;
          if (!q) return true;
          return (p.title + ' ' + p.category + ' ' + (p.summary || '')).toLowerCase().indexOf(q) >= 0;
        });
        var rows = list.map(function (p) {
          var dt = (p.publishedAt || p.createdAt || p.updatedAt || '').toString().slice(0, 10);
          return '<tr><td><b>' + esc(p.title) + '</b><div class="dim" style="font-size:11px">' +
            esc(p.category || '') + ' · ' + esc(p.status || '') + ' · ' + esc(dt || '—') + '</div></td>' +
            '<td class="actions"><span class="btn-group">' +
            '<button type="button" class="btn-sm" data-edit="' + esc(p.postId) + '">Sửa</button>' +
            '<button type="button" class="btn-sm btn-danger" data-del="' + esc(p.postId) + '">Xóa</button></span></td></tr>';
        }).join('');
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
          '<p class="dim" style="margin-top:10px">Lọc theo từ khóa và khoảng ngày đăng.</p></div>');
        el('btnNewPost').onclick = function () { renderPostForm(null); };
        function rerun() {
          draw(
            (el('postSearch') && el('postSearch').value) || '',
            (el('dateFrom') && el('dateFrom').value) || '',
            (el('dateTo') && el('dateTo').value) || ''
          );
        }
        var se = el('postSearch');
        if (se) se.onkeydown = function (ev) { if (ev.key === 'Enter') rerun(); };
        var bf = el('btnFilterDate');
        if (bf) bf.onclick = rerun;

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
      draw('');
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
    try {
      if (post.contentHtml) {
        var tmp = String(post.contentHtml);
        var mm;
        // Ảnh media-img
        var reImg = /<p class="media-img">[\s\S]*?<img[^>]+src=["'](https?:[^"']+)["'][^>]*>[\s\S]*?<\/p>/gi;
        while ((mm = reImg.exec(tmp))) {
          if (extraImgs.indexOf(mm[1]) < 0) extraImgs.push(mm[1]);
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
      '<span class="dim" id="upMsg"></span></div></div></div>' +

      '<div class="form-section">' +
      '<div class="form-section-title">PDF đính kèm (nhúng xem trong bài)</div>' +
      '<div class="img-block">' +
      '<div class="img-block-head"><b>File PDF</b><span class="dim">Upload hoặc dán link Drive/PDF</span></div>' +
      '<div id="pdfList" class="img-list"></div>' +
      '<div class="btn-group img-actions">' +
      '<button type="button" class="btn btn-outline" id="btnAddPdfUrl">+ Thêm URL PDF</button>' +
      '<label class="btn btn-outline file-btn">Upload PDF<input type="file" id="postPdfFile" accept="application/pdf,.pdf" hidden multiple></label>' +
      '<span class="dim" id="upPdfMsg"></span></div></div></div>' +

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

    var imgUrls = extraImgs.slice();
    var pdfItems = extraPdfs.slice(); // {url, title}
    var htmlItems = extraHtmlFiles.slice(); // {name, html}

    function renderImgList() {
      var box = el('imgList');
      if (!box) return;
      if (!imgUrls.length) {
        box.innerHTML = '<p class="dim empty-imgs">Chưa có ảnh trong bài.</p>';
        return;
      }
      box.innerHTML = imgUrls.map(function (u, i) {
        return '<div class="img-row">' +
          '<img src="' + esc(fixDriveUrl(u)) + '" alt="" onerror="this.style.opacity=.25">' +
          '<input type="text" value="' + esc(u) + '" data-i="' + i + '">' +
          '<button type="button" class="btn-sm btn-danger" data-rm="' + i + '">Xóa</button></div>';
      }).join('');
      $$('#imgList [data-rm]').forEach(function (b) {
        b.onclick = function () {
          imgUrls.splice(Number(b.getAttribute('data-rm')), 1);
          renderImgList();
        };
      });
      $$('#imgList input[data-i]').forEach(function (inp) {
        inp.onchange = function () { imgUrls[Number(inp.getAttribute('data-i'))] = inp.value.trim(); };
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
        return '<div class="img-row pdf-row">' +
          '<span class="pdf-icon">📄</span>' +
          '<input type="text" value="' + esc(it.url) + '" data-pdf-i="' + i + '" placeholder="URL PDF">' +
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
      if (u) { imgUrls.push(u.trim()); renderImgList(); }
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
            imgUrls.push(url);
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
      var u = prompt('Dán URL PDF hoặc link Google Drive:');
      if (u) { pdfItems.push({ url: u.trim(), title: 'Tài liệu PDF' }); renderPdfList(); }
    };
    el('postPdfFile').onchange = function () {
      var files = Array.prototype.slice.call(el('postPdfFile').files || []);
      if (!files.length) return;
      setText('#upPdfMsg', 'Đang tải ' + files.length + ' PDF…');
      var chain = Promise.resolve();
      files.forEach(function (f) {
        chain = chain.then(function () {
          return uploadFileInput(f).then(function (res) {
            var url = res.url || fixDriveUrl(res.fileId || '');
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
        imgUrls[Number(inp.getAttribute('data-i'))] = inp.value.trim();
      });
      $$('#pdfList input[data-pdf-i]').forEach(function (inp) {
        var i = Number(inp.getAttribute('data-pdf-i'));
        if (pdfItems[i]) pdfItems[i].url = inp.value.trim();
      });
      imgUrls = imgUrls.filter(Boolean).map(fixDriveUrl);
      pdfItems = pdfItems.filter(function (it) { return it && it.url; });

      // Nội dung: text (có auto-link + auto-img) + video trước, media cuối
      var body = buildContentHtml(fd.bodyText, '', fd.videoUrl);
      var mediaHtml = imgUrls.map(function (u) {
        return '<p class="media-img"><img src="' + esc(u) + '" alt="" loading="lazy"></p>';
      }).join('');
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
      if (fd.thumbnailUrl) fd.thumbnailUrl = publicImgSrc(fd.thumbnailUrl);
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
        return '<tr><td><b>' + esc(a.title) + '</b><div class="dim" style="font-size:11px">' + esc(a.url) + '</div></td>' +
          '<td class="actions"><button type="button" class="btn-sm" data-edit="' + esc(a.appId) + '">Sửa</button> ' +
          '<button type="button" class="btn-sm btn-danger" data-del="' + esc(a.appId) + '">Xóa</button></td></tr>';
      }).join('');
      setHtml('#workMain',
        '<div class="panel"><div class="toolbar"><h3 style="margin:0">Ứng dụng</h3>' +
        '<button type="button" class="btn btn-primary" id="btnNewApp">+ Thêm</button></div>' +
        '<div class="table-wrap"><table class="table"><thead><tr><th>Ứng dụng</th><th></th></tr></thead><tbody>' +
        (rows || '<tr><td colspan="2">Chưa có</td></tr>') + '</tbody></table></div>' +
        '<div id="appFormBox" class="hidden" style="margin-top:14px"></div></div>');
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
    box.innerHTML = '<form class="form" id="appForm">' +
      '<input type="hidden" name="appId" value="' + esc(app.appId || '') + '">' +
      field('Tên', 'title', app.title) + field('URL', 'url', app.url, 'url') +
      field('Nhóm', 'category', app.category || 'Chung') + field('Thứ tự', 'sortOrder', app.sortOrder || 10, 'number') +
      '<label class="span2"><button class="btn btn-primary" type="submit">Lưu</button></label></form>';
    el('appForm').onsubmit = function (e) {
      e.preventDefault();
      var d = Object.fromEntries(new FormData(e.target));
      if (!d.appId) delete d.appId;
      api('saveApp', d).then(function () { toast('Đã lưu'); renderAppsCrud(); })
        .catch(function (err) { toast(err.message); });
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
      api('saveMenu', d).then(function () {
        toast('Đã lưu');
        listCache.menus = null; listCache.menusAt = 0;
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
      field('Địa chỉ', 'address', c.address) +
      field('Điện thoại', 'phone', c.phone) +
      field('Email', 'email', c.email) +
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
      '<div class="form-section"><div class="form-section-title">Số lượng hiển thị</div><div class="form-grid-2">' +
      field('Số ứng dụng', 'homeAppsLimit', c.homeAppsLimit || '12', 'number') +
      field('Số ảnh gallery', 'galleryCount', String(gCount), 'number') +
      field('Số tin mới nhất', 'homeNewsLimit', c.homeNewsLimit || '6', 'number') +
      field('Số thông báo', 'homeNoticeLimit', c.homeNoticeLimit || '5', 'number') +
      field('Số tin API', 'homePostLimit', c.homePostLimit || '100', 'number') +
      field('ID thư mục Drive', 'driveFolderId', c.driveFolderId) +
      '</div></div>' +
      '<div class="form-section"><div class="form-section-title">Banner & gallery URL</div><div class="form-grid-2">' +
      field('Banner hero (URL)', 'bannerUrl', c.bannerUrl, 'url') + galFields +
      '</div><div class="btn-group" style="margin-top:10px">' +
      '<label class="btn btn-outline file-btn">Tải logo<input type="file" id="logoFile" accept="image/*" hidden></label>' +
      '<span class="dim" id="logoUpMsg"></span></div></div>' +
      '<div class="form-footer"><button class="btn btn-primary" type="submit">Lưu cấu hình</button></div></form>' +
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
      ['schoolName','logoUrl','address','phone','email','welcomeTitle','welcomeText','introHtml',
        'homeAppsLimit','galleryCount','homeNewsLimit','homeNoticeLimit','homePostLimit','driveFolderId','bannerUrl',
        'homeOrderIntro','homeOrderApps','homeOrderGallery','homeOrderNews','homeOrderNotice','homeOrderContact'
      ].forEach(function (k) { if (fd.has(k)) config[k] = fd.get(k); });
      for (var i = 1; i <= 12; i++) if (fd.has('gallery' + i)) config['gallery' + i] = fd.get('gallery' + i);
      ['showIntro','showApps','showGallery','showNews','showNotice','showContact'].forEach(function (k) {
        config[k] = fd.get(k) ? 'true' : 'false';
      });
      api('saveConfig', { config: config }).then(function () {
        state.config = Object.assign({}, state.config, config);
        applyLogo(); paintSide(); toast('Đã lưu cấu hình');
      }).catch(function (err) { toast(err.message); });
    };
    var lf = el('logoFile');
    if (lf) lf.onchange = function () {
      var f = lf.files && lf.files[0]; if (!f) return;
      setText('#logoUpMsg', 'Đang tải…');
      uploadFileInput(f).then(function (res) {
        var input = document.querySelector('#cfgForm input[name="logoUrl"]');
        if (input) input.value = res.url;
        state.config.logoUrl = res.url; applyLogo();
        setText('#logoUpMsg', 'OK — bấm Lưu cấu hình');
      }).catch(function (err) { setText('#logoUpMsg', err.message); });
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
      showPublic(); toast('Đã đăng xuất');
    });
  }

  function boot() {
    hide('#overlay');
    // Hiện khung trang chủ ngay (tránh chờ API lâu)
    show('#publicApp');
    hide('#workApp');
    setHtml('#publicMain',
      '<section class="hero"><div class="hero-content"><div class="badge">Đang tải…</div>' +
      '<h1>Cổng thông tin trường học</h1><p class="dim">Đang lấy dữ liệu…</p></div></section>');

    function startPublic() {
      api('publicBootstrap', {}).then(function (d) {
        apply(d, false); showPublic();
      }).catch(function (e) {
        console.warn(e.message);
        state.config = {
          schoolName: 'Cổng thông tin trường học',
          welcomeTitle: 'Cổng thông tin trường học',
          welcomeText: 'Không gian thông tin nhà trường.',
          address: '', phone: '', email: ''
        };
        showPublic();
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
  on('btnLogin', 'click', openLogin);
  on('btnCloseLogin', 'click', closeLogin);
  on('overlayBg', 'click', closeLogin);
  on('btnLogout', 'click', onLogout);
  on('btnBackPublic', 'click', function () { showPublic(); });
  on('pubHome', 'click', function (e) { e.preventDefault(); renderPublicHome(); });
  on('pubBurger', 'click', function () {
    var m = el('homeMnav'); if (m) m.classList.toggle('hidden');
  });
  on('sideToggle', 'click', function () {
    var s = el('side'); if (s) s.classList.toggle('open');
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') closeLogin();
  });

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
