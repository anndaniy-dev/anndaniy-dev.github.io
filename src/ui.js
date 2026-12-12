import { clamp, formatScore, isProbablyTouch, prefersReducedMotion } from './utils.js';
import { CFG } from './config.js';
import { CATALOG, DUCKABLES } from './objects.js';
import { dayNumber } from './rng.js';
import {
  net, fetchLeaderboard, startCheckout, openPortal, billingStatus, setName,
  createRoom, roomInfo, viewerUrl, overlayUrl, planLabel, mockResume,
  fetchStore, buyCosmetic, equipCosmetic,
} from './net.js';
import {
  iap, storeOut as iapStoreOut, buy as iapBuy, equip as iapEquip, restore as iapRestore,
} from './iap.js';

const RANK_TITLES = {
  S: 'Untouchable',
  A: 'Hands of steel',
  B: 'Solid run',
  C: 'Warming up',
  D: 'The storm won',
};

const $ = (id) => document.getElementById(id);

export class UI {
  constructor({
    save, persist, audio, shareCard, clip, stream,
    onStart, onRestart, onQuit, onPause, onResume, onEnterVR, onDuck,
    onGoLive, onStopLive, onCosmetics, onDeviceCheck, onDeviceReport,
  }) {
    this.save = save;
    this.persist = persist;
    this.audio = audio;
    this.shareCard = shareCard;
    this.clip = clip;
    this.onStart = onStart;
    this.onRestart = onRestart;
    this.onQuit = onQuit;
    this.onPause = onPause;
    this.onResume = onResume;
    this.onEnterVR = onEnterVR;
    this.onDuck = onDuck;
    this.stream = stream;
    this.onGoLive = onGoLive;
    this.onStopLive = onStopLive;
    this.onCosmetics = onCosmetics;
    this.onDeviceCheck = onDeviceCheck;
    this.onDeviceReport = onDeviceReport;
    this.deviceSnapshot = null;
    this.store = null;
    this.storeMode = false;
    this.room = null;
    this.liveCode = null;
    this.recentEvents = [];
    this.netState = { online: false };

    this.currentRun = null;
    this.clipBest = null;
    this.thumbs = {};
    this.gloveThumbs = {};
    this.lastScore = 0;
    this.reducedMotion = !!save.settings.motion || prefersReducedMotion();
    this._toastTimer = 0;
    this._flashTimer = 0;
    this._shakeTimer = 0;
    this._countdownEl = null;
    this._hintTimer = 0;
  }

  init() {
    this.el = {
      menu: $('menu'),
      results: $('results'),
      share: $('share'),
      clipStudio: $('clipStudio'),
      pause: $('pause'),
      how: $('how'),
      score: $('score'),
      timer: $('timer'),
      timerFill: $('timerFill'),
      comboWrap: $('comboWrap'),
      comboMult: $('comboMult'),
      comboFill: $('comboFill'),
      hudBest: $('hudBest'),
      hudMode: $('hudMode'),
      danger: $('danger'),
      flash: $('flash'),
      duckPrompt: $('duckPrompt'),
      callouts: $('callouts'),
      clipBox: $('clipBox'),
      clipPreview: $('clipPreview'),
      clipWait: $('clipWait'),
      clipCaption: $('clipCaption'),
      clipVideo: $('clipVideo'),
      clipTitle: $('clipTitle'),
      clipMeta: $('clipMeta'),
      shareCardImg: $('shareCardImg'),
      shareHeadline: $('shareHeadline'),
      shareLink: $('shareLink'),
    };

    // Sound / motion settings.
    this.setSwitch($('swSound'), this.save.settings.sound !== false);
    this.setSwitch($('swMotion'), this.save.settings.motion === true);
    this.setSwitch($('swClips'), this.save.settings.clips !== false);
    if (this.reducedMotion) document.body.classList.add('reduce-motion');
    this.updateSoundButton();

    // Menu.
    $('btnPlay').addEventListener('click', () => this._start('sprint'));
    $('btnDaily').addEventListener('click', () => this._start('daily'));
    $('btnHow')?.addEventListener('click', () => this.openHow());
    $('btnAlbum')?.addEventListener('click', () => this.openAlbum());
    $('btnRanks')?.addEventListener('click', () => this.openRanks());
    $('btnLocker')?.addEventListener('click', () => this.openLocker());
    $('btnLockerClose')?.addEventListener('click', () => this.closeSheet('locker'));
    $('btnStream')?.addEventListener('click', () => this.openStream());
    $('btnStreamClose')?.addEventListener('click', () => this.closeSheet('stream'));
    $('btnRanksClose')?.addEventListener('click', () => this.closeSheet('ranks'));
    $('btnRanksBack')?.addEventListener('click', () => this.closeSheet('ranks'));
    $('btnRanksRefresh')?.addEventListener('click', () => this.loadRanks());
    $('btnRanksPlay')?.addEventListener('click', () => { this.closeSheet('ranks'); this._start('daily'); });
    $('btnSaveName')?.addEventListener('click', () => this.savePlayerName());
    $('btnCreateRoom')?.addEventListener('click', () => this.createStreamRoom());
    $('btnJoinRoom')?.addEventListener('click', () => this.joinStreamRoom());
    $('btnLive')?.addEventListener('click', () => {
      if (!this.room) { this.toast('Create or join a room first'); return; }
      this.onGoLive?.(this.room.code);
    });
    $('btnStopLive')?.addEventListener('click', () => {
      this.onStopLive?.();
      this.setStreamConnected(null);
    });
    $('btnCopyViewer')?.addEventListener('click', () => this.copyViewerLink());
    $('btnAlbumClose')?.addEventListener('click', () => this.closeSheet('album'));
    $('btnAlbumBack')?.addEventListener('click', () => this.closeSheet('album'));
    $('btnAlbumPlay')?.addEventListener('click', () => { this.closeSheet('album'); this._start('sprint'); });
    $('btnHowPlay')?.addEventListener('click', () => { this.closeSheet('how'); this._start('sprint'); });
    $('btnHowClose')?.addEventListener('click', () => this.closeSheet('how'));

    // Results.
    $('btnAgain')?.addEventListener('click', () => { this.closeSheet('results'); this.onRestart?.(); });
    $('btnMenu')?.addEventListener('click', () => { this.closeSheet('results'); this.onQuit?.(); });
    $('btnResultClose')?.addEventListener('click', () => { this.closeSheet('results'); this.onQuit?.(); });
    $('btnShare')?.addEventListener('click', () => this.openShare());

    // Share.
    $('btnShareClose')?.addEventListener('click', () => this.closeSheet('share'));
    $('btnDownload')?.addEventListener('click', () => this.downloadCard());
    $('btnCopy')?.addEventListener('click', () => this.copyChallenge());
    $('btnShareNative')?.addEventListener('click', () => this.shareNative());

    // Clip.
    $('btnClipSave')?.addEventListener('click', () => this.downloadClip());
    $('btnClipOpen')?.addEventListener('click', () => this.openClipStudio());
    $('btnClipClose')?.addEventListener('click', () => this.closeSheet('clipStudio'));
    $('btnClipDownload')?.addEventListener('click', () => this.downloadClip());
    $('btnClipShare')?.addEventListener('click', () => this.shareClip());
    $('btnClipCopy')?.addEventListener('click', () => this.copyClipCaption());

    // Pause.
    $('btnPause')?.addEventListener('click', () => this.onPause?.());
    $('btnPauseClose')?.addEventListener('click', () => this.onResume?.());
    $('btnDevice')?.addEventListener('click', () => this.openDevice());
    $('btnDeviceClose')?.addEventListener('click', () => this.closeSheet('device'));
    $('btnDeviceBack')?.addEventListener('click', () => this.closeSheet('device'));
    $('btnDeviceRefresh')?.addEventListener('click', () => this.openDevice());
    $('btnDeviceCopy')?.addEventListener('click', () => this.copyDeviceReport());
    $('btnRestore')?.addEventListener('click', () => this.restorePurchases());
    $('btnResume')?.addEventListener('click', () => this.onResume?.());
    $('btnRestart')?.addEventListener('click', () => { this.hidePause(); this.onRestart?.(); });
    $('btnQuit')?.addEventListener('click', () => { this.hidePause(); this.onQuit?.(); });
    $('btnSound')?.addEventListener('click', () => this.toggleSound());
    $('swSound')?.addEventListener('click', () => {
      this.save.settings.sound = !(this.save.settings.sound !== false);
      this.persist(this.save);
      this.audio.setEnabled(this.save.settings.sound);
      this.setSwitch($('swSound'), this.save.settings.sound);
      this.updateSoundButton();
    });
    $('swMotion')?.addEventListener('click', () => {
      this.save.settings.motion = !this.save.settings.motion;
      this.persist(this.save);
      this.reducedMotion = this.save.settings.motion || prefersReducedMotion();
      document.body.classList.toggle('reduce-motion', this.reducedMotion);
      this.setSwitch($('swMotion'), this.save.settings.motion);
    });
    $('swClips')?.addEventListener('click', () => {
      this.save.settings.clips = !(this.save.settings.clips !== false);
      this.persist(this.save);
      if (this.clip) this.clip.enabled = this.save.settings.clips && this.clip.supported;
      this.setSwitch($('swClips'), this.save.settings.clips);
    });

    // VR / fullscreen.
    $('btnVr')?.addEventListener('click', () => this.onEnterVR?.());
    $('btnFullscreen')?.addEventListener('click', () => this.toggleFullscreen());
    if (document.documentElement.requestFullscreen && !isProbablyTouch()) {
      const f = $('btnFullscreen');
      if (f) f.hidden = false;
    }

    // Duck.
    const duck = $('btnDuck');
    const press = (e) => {
      e.preventDefault();
      this.onDuck?.(0.95);
      document.body.classList.add('ducked');
    };
    duck?.addEventListener('pointerdown', press, { passive: false });
    duck?.addEventListener('contextmenu', (e) => e.preventDefault());

    if (navigator.share) {
      const n = $('btnShareNative');
      if (n) n.hidden = false;
    }

    this.updateMenu();
    this.updateInputNote();
  }

  _start(mode) {
    this.audio?.unlock();
    this.audio?.uiSelect();
    this.closeSheet('how');
    this.closeSheet('results');
    this.closeSheet('share');
    this.closeSheet('clipStudio');
    this.onStart?.(mode);
  }

  /* --------------------------------------------------------------- screens */

  enterGame() {
    document.body.classList.add('playing');
    document.body.classList.remove('ducked', 'frenzy');
    this.el.menu.classList.add('hidden');
    this.closeSheet('how');
    this.closeSheet('results');
    this.closeSheet('share');
    this.closeSheet('clipStudio');
    this.el.callouts.innerHTML = '';
    const banner = $('chatBanner');
    if (banner) banner.hidden = true;
    this.hideFirstHint();
    this._maybeFirstHint();
    this._countdownEl = null;
    this.lastScore = -1;
    this.setScore(0);
    this.el.comboWrap.classList.remove('on');
    this.el.timerFill.style.transform = 'scaleX(1)';
    this.el.timer.classList.remove('low');
    this.el.danger.style.opacity = '0';
    this.el.duckPrompt.classList.remove('on');
    this.el.hudBest.textContent = formatScore(this.save.best.sprint || 0);
  }

  _maybeFirstHint() {
    const hint = $('firstHint');
    if (!hint) return;
    if ((this.save.runs || 0) > 0) { hint.hidden = true; return; }
    const touch = isProbablyTouch();
    hint.innerHTML = `<b>${touch ? 'Tap' : 'Click'} it when the ring turns white.</b>`
      + `<span>${touch ? 'Tap the object' : 'Aim + click'} — everything else is just noise. Big red thing? Duck.</span>`;
    hint.hidden = false;
    clearTimeout(this._hintTimer);
    this._hintTimer = setTimeout(() => { hint.hidden = true; }, 8000);
  }

  hideFirstHint() {
    const hint = $('firstHint');
    if (hint) hint.hidden = true;
  }

  exitGame() {
    document.body.classList.remove('playing', 'frenzy', 'ducked');
    this.el.menu.classList.remove('hidden');
    this.el.callouts.innerHTML = '';
    this.el.danger.style.opacity = '0';
    this.el.duckPrompt.classList.remove('on');
    this.el.comboWrap.classList.remove('on');
    this.updateMenu();
  }

  updateMenu() {
    if (!this.el) return;
    $('bestLabel').textContent = formatScore(this.save.best.sprint || 0);
    $('runsLabel').textContent = String(this.save.runs || 0);
    $('streakLabel').textContent = String(this.save.daily?.streak || 0);
    this.el.hudBest.textContent = formatScore(this.save.best.sprint || 0);
    this._albumCount();
  }

  _albumCount() {
    const album = this.save.album || {};
    const caught = CATALOG.filter((d) => album[d.id]).length;
    const badge = $('albumCount');
    if (badge) badge.textContent = `${caught}/${CATALOG.length}`;
    const score = $('albumScore');
    if (score) score.textContent = `${caught} / ${CATALOG.length}`;
    return caught;
  }

  setThumbnails(map) {
    this.thumbs = map || {};
    if (document.getElementById('albumGrid')) this.renderAlbum();
  }

  setGloveThumbs(map) {
    this.gloveThumbs = map || {};
    if ($('locker')?.classList.contains('open')) this.renderLocker();
  }

  openAlbum() {
    this.renderAlbum();
    this.openSheet('album');
    if (!this._thumbsReady) {
      this._thumbsReady = true;
      this.onNeedThumbs?.();
    }
  }

  renderAlbum() {
    const grid = $('albumGrid');
    if (!grid) return;
    const album = this.save.album || {};
    this._albumCount();
    grid.innerHTML = '';
    for (const def of CATALOG) {
      const n = album[def.id] || 0;
      const tile = document.createElement('div');
      tile.className = `album-tile${n ? '' : ' locked'}`;
      tile.title = n ? `${def.label} — caught ${n}×` : 'Not caught yet';
      const src = this.thumbs[def.id];
      tile.innerHTML = `${src ? `<img src="${src}" alt="${n ? def.label : ''}" loading="lazy">` : ''}`
        + `<span class="name">${n ? def.label : '???'}</span>`
        + (n ? `<span class="count">×${n}</span>` : '');
      grid.appendChild(tile);
    }
  }

  updateInputNote() {
    const n = $('inputNote');
    if (!n) return;
    if (isProbablyTouch()) {
      n.innerHTML = 'Tap objects to catch. <b>Duck</b> button bottom-right — the big stuff is not a suggestion.';
    } else {
      n.innerHTML = 'Mouse: aim + click to catch. <b>Space</b> to duck. VR: reach out — <b>duck for real</b>.';
    }
  }

  /* --------------------------------------------------------------- device */

  openDevice() {
    const s = this.onDeviceCheck?.();
    this.deviceSnapshot = s || null;
    this.renderDevice(s);
    this.openSheet('device');
  }

  renderDevice(s) {
    const grid = $('deviceGrid');
    const note = $('deviceNote');
    if (!grid) return;
    if (!s) {
      grid.innerHTML = '<div class="device-stat"><span class="k">Status</span><span class="v">No diagnostics</span></div>';
      return;
    }
    const fpsCls = s.fps >= 60 ? 'good' : (s.fps >= 45 ? '' : 'bad');
    const callCls = s.calls <= 150 ? 'good' : (s.calls <= 220 ? '' : 'bad');
    const stats = [
      ['FPS', `${s.fps.toFixed(1)}`, fpsCls],
      ['Frame', `${s.ms.toFixed(2)} ms`, ''],
      ['Worst frame', `${s.worstMs.toFixed(1)} ms`, ''],
      ['Draw calls', String(s.calls), callCls],
      ['Triangles', s.triangles.toLocaleString('en-US'), ''],
      ['Buffer', `${s.width}×${s.height} @${s.pixelRatio}x`, ''],
      ['XR', s.xr ? 'presenting' : 'browser', s.xr ? 'good' : ''],
      ['Quest', s.quest ? 'yes' : 'no', ''],
      ['Hands', `${s.hands} · tracking ${s.handTracking ? 'on' : 'off'}`, ''],
      ['Controllers', String(s.controllers), ''],
      ['Gloves', String(s.gloves), ''],
      ['Geometries', String(s.geometries), ''],
      ['Textures', String(s.textures), ''],
      ['Programs', String(s.programs), ''],
      ['State', s.state, ''],
      ['Heap', s.memory ? `${s.memory.used} / ${s.memory.total} MB` : 'n/a', ''],
    ];
    grid.innerHTML = stats.map(([k, v, cls]) => `<div class="device-stat"><span class="k">${k}</span><span class="v ${cls}">${escapeHtml(v)}</span></div>`).join('');
    if (note) {
      note.innerHTML = s.warnings.length
        ? `<span style="color:var(--red)">${s.warnings.map(escapeHtml).join('<br>')}</span>`
        : '<span style="color:var(--mint)">No warnings. If you are on Quest, confirm you are in VR and hand tracking is on.</span>';
    }
  }

  async copyDeviceReport() {
    if (!this.deviceSnapshot) { this.toast('Open the device check first'); return; }
    const text = this.onDeviceReport?.(this.deviceSnapshot) || '';
    try {
      await navigator.clipboard.writeText(text);
      this.toast('Device report copied');
    } catch {
      this.toast('Copy failed');
    }
  }

  showPerf(on) {
    const el = $('perf');
    if (el) el.hidden = !on;
    this._perfOn = !!on;
  }

  updatePerf(s) {
    if (!this._perfOn || !s) return;
    const el = $('perf');
    if (!el) return;
    el.textContent = `FPS ${s.fps.toFixed(0)} · ${s.ms.toFixed(1)}ms · ${s.calls} calls · ${(s.triangles / 1000).toFixed(0)}k tris`;
  }

  /* ---------------------------------------------------------------- locker */

  setStore(store) {
    this.store = store || null;
    this.storeError = false;
    if (store) net.store = store;
    if ($('locker')?.classList.contains('open')) this.renderLocker();
  }

  setStoreMode(on) {
    this.storeMode = !!on;
    if (!on) return;
    for (const id of ['btnStream', 'btnRanks']) {
      const b = $(id);
      if (b) b.hidden = true;
    }
    document.body.classList.add('store-build');
  }

  async openLocker() {
    this.openSheet('locker');
    this.storeError = false;
    if (iap.available) {
      const store = iapStoreOut();
      this.setStore(store);
      this.onCosmetics?.(store);
      this.renderLocker();
      return;
    }
    if (!net.online) {
      this.store = null;
      this.renderLocker();
      return;
    }
    const store = await fetchStore();
    if (!store) {
      this.storeError = true;
      this.store = null;
      this.renderLocker();
      return;
    }
    this.setStore(store);
    this.onCosmetics?.(store);
    if (!this._gloveThumbsReady) {
      this._gloveThumbsReady = true;
      this.onNeedGloveThumbs?.(store.items.filter((i) => i.category === 'gloves'));
    }
    this.renderLocker();
  }

  _cosPreview(item) {
    if (item.category === 'gloves') {
      const img = this.gloveThumbs?.[item.id];
      if (img) return `<div class="cos-preview gloves"><img src="${img}" alt="${escapeHtml(item.name)} glove" /></div>`;
      const l = item.colors?.left || '#2aa88f';
      const r = item.colors?.right || '#d4ae00';
      return `<div class="cos-preview gloves"><i style="background:${l};color:${l}"></i><i style="background:${r};color:${r}"></i></div>`;
    }
    if (item.category === 'fx') {
      const dots = (item.colors || ['#ffe14d']).map((c) => `<i style="background:${c};color:${c}"></i>`).join('');
      return `<div class="cos-preview fx">${dots}</div>`;
    }
    if (item.category === 'clip') {
      return `<div class="cos-preview clip" style="--a:${item.accent || '#ffe14d'};--h:${item.hazard || '#ff5a1f'};--p:${item.paper || '#fff6e0'}"><div class="frame"></div></div>`;
    }
    return `<div class="cos-preview"><span style="font-family:var(--display);font-size:22px;color:var(--yellow)">★</span></div>`;
  }

  _cosCard(item) {
    const owned = !!item.owned;
    const equipped = !!item.equipped;
    const price = item.priceLabel || (item.price ? `$${item.price.toFixed(2)}` : 'Included');
    const flag = equipped ? '<span class="flag">Equipped</span>'
      : (owned ? '<span class="flag">Owned</span>' : (item.unavailable ? '<span class="flag">Soon</span>' : ''));
    let action = '';
    if (equipped) action = '<button class="btn ghost" disabled>Equipped</button>';
    else if (owned) action = `<button class="btn" data-equip="${item.id}">Equip</button>`;
    else if (item.unavailable) action = '<button class="btn ghost" disabled>Coming soon</button>';
    else action = `<button class="btn primary" data-buy="${item.id}">Buy ${price}</button>`;
    return `<div class="cos-card${equipped ? ' equipped' : ''}">
      ${flag}
      ${this._cosPreview(item)}
      <div class="cos-name">${escapeHtml(item.name)}</div>
      <div class="cos-desc">${escapeHtml(item.desc || '')}</div>
      <div class="cos-foot"><span class="cos-price">${price}</span>${action}</div>
    </div>`;
  }

  renderLocker() {
    const body = $('lockerBody');
    const status = $('lockerStatus');
    const note = $('lockerNote');
    if (!body) return;
    if (!net.online) {
      body.innerHTML = '<p class="hint">The locker needs the live server. Run <code>node incoming/tools/live-server.js</code> and reload. The default gloves, sparks and Hazard clip theme still work.</p>';
      if (status) status.textContent = 'Offline — default look only.';
      return;
    }
    if (!this.store) {
      body.innerHTML = this.storeError
        ? '<p class="hint">Could not load the locker. Check that the live server is running, then reopen.</p>'
        : '<p class="hint">Loading the locker…</p>';
      return;
    }
    const store = this.store;
    const eq = store.equippedDetail || {};
    if (status) {
      status.textContent = `Wearing: ${eq.gloves?.name || 'Standard'} · ${eq.fx?.name || 'Sparks'} · ${eq.clip?.name || 'Hazard'}`;
    }
    const restoreBtn = $('btnRestore');
    if (restoreBtn) restoreBtn.hidden = store.provider !== 'meta';
    const cats = store.categories || [];
    let html = '';
    for (const cat of cats) {
      const items = store.items.filter((i) => i.category === cat.id);
      html += `<div class="locker-section">
        <div class="locker-head"><h3>${escapeHtml(cat.label)}</h3><span>${escapeHtml(cat.hint || '')}</span></div>
        <div class="locker-grid">${items.map((i) => this._cosCard(i)).join('')}</div>
      </div>`;
    }
    const bundle = store.items.find((i) => i.category === 'bundle');
    if (bundle) {
      const grants = (bundle.grants || []).map((id) => store.items.find((i) => i.id === id)?.name || id);
      const owned = (bundle.grants || []).every((id) => store.owned.includes(id));
      html += `<div class="bundle-row">
        <div class="txt"><b>${escapeHtml(bundle.name)}</b><span>${grants.join(' + ')}</span></div>
        ${owned
          ? '<span class="cos-price">OWNED</span>'
          : `<button class="btn primary" data-buy="${bundle.id}">Buy $${bundle.price.toFixed(2)}</button>`}
      </div>`;
    }
    body.innerHTML = html;
    if (note) {
      note.textContent = store.provider === 'meta'
        ? 'Purchases are handled by Meta Horizon Store. Restore them anytime. No loot boxes, no random drops.'
        : 'Cosmetics are yours forever. No loot boxes, no random drops, no pay-to-win.';
    }

    body.querySelectorAll('[data-equip]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const sku = btn.dataset.equip;
        btn.disabled = true;
        const res = iap.available ? iapEquip(sku) : await equipCosmetic(sku);
        btn.disabled = false;
        if (!res || res.error) { this.toast('Could not equip'); return; }
        this.setStore(res);
        this.onCosmetics?.(res);
        const item = res.items.find((i) => i.id === sku);
        this.toast(`${item?.name || 'Item'} equipped`);
      });
    });
    body.querySelectorAll('[data-buy]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const sku = btn.dataset.buy;
        btn.disabled = true;
        const res = iap.available ? await iapBuy(sku) : await buyCosmetic(sku);
        btn.disabled = false;
        if (res?.url) { location.href = res.url; return; }
        if (res?.error === 'already-owned') { this.toast('Already owned'); return; }
        if (iap.available && res?.items) {
          this.setStore(res);
          this.onCosmetics?.(res);
          const item = res.items.find((i) => i.id === sku);
          this.toast(`${item?.name || 'Item'} unlocked`);
          return;
        }
        if (res?.error === 'purchase-cancelled') this.toast('Purchase cancelled');
        else if (res?.error === 'iap-unavailable') this.toast('Meta billing is not available here');
        else this.toast('Could not start checkout');
      });
    });
  }

  /* ------------------------------------------------------- streamer mode */

  objectLabel(id) {
    const def = CATALOG.find((d) => d.id === id) || DUCKABLES.find((d) => d.id === id);
    return def ? def.label : String(id || 'OBJECT').toUpperCase();
  }

  setNetState(state) {
    this.netState = state || { online: false };
    const online = !!(state?.online && net.profile);
    const status = $('streamStatus');
    if (status) {
      status.classList.toggle('on', online);
      status.classList.toggle('off', !online);
      status.innerHTML = online
        ? `<i></i><span>Connected as <b style="color:var(--ink)">${escapeHtml(net.profile.name)}</b> · ${escapeHtml(planLabel())} plan</span>`
        : '<i></i><span>Local mode — run <code>node incoming/tools/live-server.js</code> to enable ranks + streaming.</span>';
    }
    const name = $('playerName');
    if (name && net.profile) name.value = net.profile.name;
    for (const id of ['btnLive', 'btnCreateRoom', 'btnJoinRoom']) {
      const b = $(id);
      if (b) b.disabled = !online;
    }
    this.renderPlan();
  }

  renderPlan() {
    const card = $('planCard');
    if (!card) return;
    const p = net.profile;
    const online = net.online && !!p;
    if (!online) {
      card.innerHTML = `<div class="plan-head"><h3>Streamer Pass</h3><span class="plan-price">$7.99<small> / month</small></span></div>
        <p class="hint" style="margin:0">Connect the live server to manage a plan. Demo billing only.</p>`;
      return;
    }
    const plan = p.plan || 'free';
    const billing = p.billing || {};
    const price = billing.priceMonthly || 7.99;
    const untilTs = billing.planUntil || p.planUntil || 0;
    const until = untilTs ? new Date(untilTs).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : '';
    const trialUsed = !!p.trialUsed;
    const canceling = !!billing.cancelAtPeriodEnd;
    const pastDue = billing.status === 'past_due';
    const feats = ['Chat throw queue', 'Channel-point rewards', 'Custom overlay + clip theme', '5 custom objects', 'Stream analytics', 'Monthly object drop'];
    const featHtml = feats.map((f) => `<span>${f}</span>`).join('');

    if (plan === 'free') {
      card.innerHTML = `<div class="plan-head"><h3>Streamer Pass</h3><span class="plan-price">$${price}<small> / month</small></span></div>
        <div class="plan-feats">${featHtml}</div>
        <div class="plan-actions">
          ${trialUsed ? '' : '<button class="btn primary" data-billing="trial">Start 7-day free trial</button>'}
          <button class="btn" data-billing="pro">Subscribe · $${price}/mo</button>
        </div>
        <p class="hint" style="margin:8px 0 0">Monthly subscription · cancel anytime · demo checkout</p>`;
    } else {
      const label = plan === 'trial' ? 'Pro trial' : 'Streamer Pro';
      const line = canceling
        ? `Cancels ${until} — access until then`
        : `${plan === 'trial' ? 'Trial ends' : 'Renews'} ${until} · then $${price}/mo`;
      card.innerHTML = `<div class="plan-head"><h3>${label}</h3><span class="plan-price">ACTIVE</span></div>
        <p class="plan-renew" ${pastDue ? 'style="color:var(--red)"' : ''}>${pastDue ? 'Payment failed — 3-day grace, update billing' : line}</p>
        <div class="plan-feats">${featHtml}</div>
        <div class="plan-actions">
          <button class="btn" data-billing="portal">Manage plan</button>
          ${canceling && billing.mock ? '<button class="btn ghost" data-billing="resume">Resume</button>' : ''}
        </div>
        <p class="hint" style="margin:8px 0 0">${billing.mock === false ? 'Billed securely by the payment provider.' : 'Demo billing — no card is charged.'}</p>`;
    }

    card.querySelectorAll('[data-billing]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const want = btn.dataset.billing;
        btn.disabled = true;
        if (want === 'portal') {
          const res = await openPortal();
          btn.disabled = false;
          if (res?.url) location.href = res.url;
          else this.toast('Could not open billing');
          return;
        }
        if (want === 'resume') {
          await mockResume();
          btn.disabled = false;
          this.setNetState({ online: net.online });
          this.toast('Plan resumed');
          return;
        }
        const res = await startCheckout({ trial: want === 'trial' });
        btn.disabled = false;
        if (res?.error === 'trial-used') this.toast('Trial already used');
        else if (res?.error) this.toast('Could not start checkout');
        else if (res?.url) location.href = res.url;
        else this.toast('Could not start checkout');
      });
    });
  }

  async restorePurchases() {
    if (!iap.available) { this.toast('Restore is only available in the store build'); return; }
    const store = await iapRestore();
    this.setStore(store);
    this.onCosmetics?.(store);
    this.toast('Purchases restored');
  }

  async savePlayerName() {
    const input = $('playerName');
    const name = input?.value.trim();
    if (!name) { this.toast('Add a name first'); return; }
    if (!net.online) { this.toast('Live server not connected'); return; }
    const res = await setName(name);
    if (res) {
      this.toast('Name saved');
      this.setNetState({ online: true });
    } else {
      this.toast('Could not save the name');
    }
  }

  async createStreamRoom() {
    if (!net.online) { this.toast('Live server not connected'); return; }
    const accent = planLabel() !== 'free' ? '#3cf0c0' : '#ffe14d';
    const room = await createRoom(accent);
    if (!room) { this.toast('Could not create a room'); return; }
    if (room.error) {
      if (room.upgrade) {
        this.toast(`Free plan includes ${room.limit || 1} room — upgrade for more`);
        const card = $('planCard');
        card?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      } else {
        this.toast('Could not create a room');
      }
      return;
    }
    this.room = room;
    this.renderStreamLinks();
    this.toast(room.reused ? `Using your room ${room.code}` : `Room ${room.code} created`);
  }

  async joinStreamRoom() {
    const input = $('roomCode');
    const code = (input?.value || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
    if (code.length !== 4) { this.toast('Room codes are 4 characters'); return; }
    const info = await roomInfo(code);
    if (!info) { this.toast('Room not found'); return; }
    this.room = info;
    this.renderStreamLinks();
    this.toast(`Joined room ${info.code}`);
  }

  renderStreamLinks() {
    const box = $('streamLinks');
    if (!box) return;
    if (!this.room) { box.hidden = true; return; }
    box.hidden = false;
    const code = this.room.code;
    if ($('roomCode')) $('roomCode').value = code;
    const view = viewerUrl(code);
    const over = overlayUrl(code);
    const v = $('viewerLink');
    if (v) { v.href = view; v.textContent = view.replace(location.origin, ''); }
    const o = $('overlayLink');
    if (o) { o.href = over; o.textContent = over.replace(location.origin, ''); }
    const t = $('throwUrl');
    if (t) t.textContent = `/api/stream/${code}/throw`;
  }

  openStream() {
    if (this.storeMode) { this.toast('Streamer Mode is available on the web version'); return; }
    this.setNetState({ online: net.online });
    this.renderStreamLinks();
    this.renderStreamEvents();
    this.openSheet('stream');
  }

  showChatBanner({ user, label } = {}) {
    const el = $('chatBanner');
    if (!el) return;
    $('chatUser').textContent = (user || 'CHAT').toUpperCase();
    $('chatObject').textContent = String(label || 'OBJECT').toUpperCase();
    el.hidden = false;
    clearTimeout(this._chatBannerTimer);
    this._chatBannerTimer = setTimeout(() => { el.hidden = true; }, 2800);
  }

  setStreamConnected(code) {
    this.liveCode = code || null;
    const chip = $('liveChip');
    if (chip) {
      chip.hidden = !code;
      const roomEl = $('liveRoom');
      if (roomEl) roomEl.textContent = code || '';
    }
    const live = $('btnLive');
    const stop = $('btnStopLive');
    if (live) live.hidden = !!code;
    if (stop) stop.hidden = !code;
    const dot = $('liveDot');
    if (dot) dot.hidden = !code;
  }

  onStreamEvent(ev) {
    if (!ev) return;
    this.recentEvents.unshift(ev);
    if (this.recentEvents.length > 20) this.recentEvents.pop();
    if ($('stream').classList.contains('open')) this.renderStreamEvents();
  }

  renderStreamEvents() {
    const box = $('streamEvents');
    if (!box) return;
    if (!this.recentEvents.length) {
      box.innerHTML = '<p class="hint">No events yet. When chat throws something it shows up here.</p>';
      return;
    }
    box.innerHTML = this.recentEvents.slice(0, 8).map((ev) => {
      const time = new Date(ev.at || Date.now()).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      if (ev.type === 'throw') {
        return `<div class="event-row"><span class="tag">THROW</span><b>${escapeHtml(ev.user || 'CHAT')}</b> threw a ${escapeHtml(this.objectLabel(ev.object))}<time>${time}</time></div>`;
      }
      if (ev.type === 'catch') {
        return `<div class="event-row catch"><span class="tag">CAUGHT</span><b>${escapeHtml(ev.user || 'CHAT')}</b> · ${escapeHtml(ev.label || 'object')} +${formatScore(ev.points || 0)}<time>${time}</time></div>`;
      }
      if (ev.type === 'dodge') {
        return `<div class="event-row catch"><span class="tag">DODGED</span><b>${escapeHtml(ev.user || 'CHAT')}</b> · ${escapeHtml(ev.label || 'object')} +${formatScore(ev.points || 0)}<time>${time}</time></div>`;
      }
      if (ev.type === 'bonk') {
        return `<div class="event-row bonk"><span class="tag">BONK</span><b>${escapeHtml(ev.user || 'CHAT')}</b> · ${escapeHtml(ev.label || 'object')}<time>${time}</time></div>`;
      }
      return '';
    }).join('');
  }

  copyViewerLink() {
    if (!this.room) { this.toast('No room yet'); return; }
    const url = viewerUrl(this.room.code);
    navigator.clipboard.writeText(url)
      .then(() => this.toast('Play link copied'))
      .catch(() => this.toast('Copy failed'));
  }

  /* ------------------------------------------------------------ daily ranks */

  openRanks() {
    if (this.storeMode) { this.toast('Daily ranks are available on the web version'); return; }
    const day = dayNumber();
    const el = $('rankDay');
    if (el) el.textContent = `#${day}`;
    this.openSheet('ranks');
    this.loadRanks();
  }

  async loadRanks() {
    const day = dayNumber();
    const list = $('rankList');
    const note = $('rankNote');
    if (!list) return;
    if (!net.online) {
      list.innerHTML = '<p class="hint">Ranks need the live server. Run <code>node incoming/tools/live-server.js</code> and reload.</p>';
      if (note) note.textContent = 'Local scores are still saved on this device.';
      return;
    }
    list.innerHTML = '<p class="hint">Loading…</p>';
    const data = await fetchLeaderboard(day);
    if (!data) {
      list.innerHTML = '<p class="hint">Could not load the leaderboard.</p>';
      return;
    }
    const mine = net.profile?.name;
    if (!data.top.length) {
      list.innerHTML = '<p class="hint">No scores yet today. Be the first.</p>';
    } else {
      list.innerHTML = data.top.map((row) => {
        const cls = ['rank-row'];
        if (row.rank <= 3) cls.push(`top${row.rank}`);
        if (row.name === mine) cls.push('me');
        return `<div class="${cls.join(' ')}"><span class="pos">${row.rank}</span><span class="name">${escapeHtml(row.name)}</span><span class="score">${formatScore(row.score)}</span></div>`;
      }).join('');
    }
    if (note) {
      const own = this.save.daily?.day === day ? this.save.daily.best : 0;
      note.textContent = `${data.count} player${data.count === 1 ? '' : 's'} today · your daily best ${formatScore(own)}`;
    }
  }

  showDailyRank(res) {
    const el = $('serverRank');
    if (!el || !res) return;
    el.hidden = false;
    el.textContent = `DAILY RANK #${res.rank} OF ${res.count} · SCORE SAVED`;
  }

  setChallenge({ daily = false, seed = null } = {}) {
    const eyebrow = $('eyebrow');
    if (eyebrow) eyebrow.textContent = daily ? 'Daily challenge · same storm for everyone' : 'Challenge link · beat this storm';
    const play = $('btnPlay');
    if (play) play.innerHTML = 'Beat this storm <span class="kbd">SPACE</span>';
    const dailyBtn = $('btnDaily');
    if (dailyBtn) dailyBtn.hidden = true;
    const note = $('inputNote');
    if (note && seed) note.innerHTML = `You opened a seeded storm. <b>Same objects, same order</b> — play it, then send your score back.`;
  }

  setVrAvailable(ok) {
    const b = $('btnVr');
    if (b) b.hidden = !ok;
    if (ok) this.updateInputNote();
  }

  /* ------------------------------------------------------------------- hud */

  setScore(n) {
    const s = this.el.score;
    const v = Math.round(n);
    if (v === this.lastScore) return;
    this.lastScore = v;
    s.textContent = formatScore(v);
    s.classList.remove('bump');
    void s.offsetWidth;
    s.classList.add('bump');
  }

  hud(p) {
    if (!p) return;
    this.setScore(p.score);
    if (p.score > 0) this.hideFirstHint();
    const frac = p.duration ? clamp(p.timeLeft / p.duration, 0, 1) : 0;
    this.el.timerFill.style.transform = `scaleX(${frac})`;
    this.el.timer.classList.toggle('low', p.timeLeft <= 10);

    const comboOn = p.combo > 1;
    this.el.comboWrap.classList.toggle('on', comboOn);
    if (comboOn) {
      this.el.comboMult.textContent = `×${p.multiplier.toFixed(1)}${p.frenzy ? ' FRENZY' : ''}`;
      this.el.comboMult.classList.toggle('hot', p.frenzy);
      this.el.comboFill.style.width = `${((p.combo % CFG.scoring.comboStep) / CFG.scoring.comboStep) * 100}%`;
    }

    this.el.hudMode.textContent = p.daily ? `DAILY #${p.daily}` : (p.mode?.label || 'SPRINT').toUpperCase();
    const danger = clamp(p.danger || 0, 0, 1);
    this.el.danger.style.opacity = String(danger * 0.14);
    this.el.duckPrompt.classList.toggle('on', danger > 0.16);
    document.body.classList.toggle('ducked', !!p.ducked);
  }

  countdown(text) {
    if (text == null) {
      if (this._countdownEl) {
        this._countdownEl.remove();
        this._countdownEl = null;
      }
      return;
    }
    if (this._countdownEl) this._countdownEl.remove();
    const el = document.createElement('div');
    el.className = 'callout countdown';
    el.textContent = text;
    this.el.callouts.appendChild(el);
    this._countdownEl = el;
  }

  callout(title, kind = '', sub = null) {
    if (!title) return;
    // One action callout at a time — keeps the frame readable.
    for (const c of [...this.el.callouts.children]) {
      if (!c.classList.contains('countdown')) c.remove();
    }
    const el = document.createElement('div');
    el.className = `callout ${kind}`;
    el.innerHTML = `${escapeHtml(title)}${sub ? `<span class="callout-sub">${escapeHtml(sub)}</span>` : ''}`;
    this.el.callouts.appendChild(el);
    setTimeout(() => el.remove(), 820);
    while (this.el.callouts.children.length > 6) {
      this.el.callouts.firstElementChild?.remove();
    }
  }

  setFrenzy(on) {
    document.body.classList.toggle('frenzy', !!on);
  }

  shake() {
    if (this.reducedMotion) return;
    clearTimeout(this._shakeTimer);
    document.body.classList.remove('shake');
    void document.body.offsetWidth;
    document.body.classList.add('shake');
    this._shakeTimer = setTimeout(() => document.body.classList.remove('shake'), 380);
  }

  flash() {
    if (this.reducedMotion) return;
    clearTimeout(this._flashTimer);
    this.el.flash.classList.add('on');
    this._flashTimer = setTimeout(() => this.el.flash.classList.remove('on'), 90);
  }

  /* --------------------------------------------------------------- results */

  showResults(run) {
    this.currentRun = run;
    document.body.classList.remove('frenzy', 'ducked');
    this.el.danger.style.opacity = '0';
    this.el.duckPrompt.classList.remove('on');

    $('resultKicker').textContent = run.mode === 'daily'
      ? `Daily #${run.dailyNumber} complete`
      : 'Sprint complete';
    $('resultTitle').textContent = run.newBest ? 'That is your best' : RANK_TITLES[run.rank];
    $('rankLetter').textContent = run.rank;
    $('rank').dataset.rank = run.rank;
    $('resultScore').textContent = formatScore(run.score);
    $('resultSub').textContent = run.newBest
      ? `Previous best ${formatScore(run.prevBest)}`
      : `Best ${formatScore(run.best)} · ${run.delta >= 0 ? '+' : ''}${formatScore(run.delta)}`;
    $('pbBadge').hidden = !run.newBest;

    $('statCatches').textContent = String(run.catches);
    $('statPerfect').textContent = String(run.perfects);
    $('statDodges').textContent = String(run.dodges);
    $('statCombo').textContent = String(run.bestCombo);
    $('statAcc').innerHTML = `${Math.round(run.accuracy * 100)}<small>%</small>`;
    $('statBonks').textContent = String(run.bonks);
    $('statMisses').textContent = String(run.misses);
    $('statTop').textContent = run.topCatch ? run.topCatch.label : '–';

    const note = $('topCatchNote');
    if (run.topCatch) {
      note.hidden = false;
      $('topCatchValue').textContent = `${run.topCatch.label}  +${formatScore(run.topCatch.points)}`;
    } else {
      note.hidden = true;
    }

    this._renderClipBox();
    this.openSheet('results');
  }

  _renderClipBox() {
    const box = this.el.clipBox;
    const wait = this.el.clipWait;
    const best = this.clipBest || this.clip?.best;
    if (best?.url) {
      box.hidden = false;
      wait.hidden = true;
      this.el.clipPreview.src = best.url;
      this.el.clipPreview.play?.().catch(() => {});
      this.el.clipCaption.textContent = best.meta?.caption
        ? `${best.meta.caption} · vertical + captioned`
        : 'Vertical, captioned, ready for TikTok / Reels / Shorts.';
    } else {
      box.hidden = true;
      wait.hidden = false;
      wait.textContent = this.clip?.supported === false
        ? 'This browser cannot record a clip. Share the run card instead.'
        : 'Rolling highlight reels… big catches auto-record a vertical clip.';
    }
  }

  onClip(best) {
    this.clipBest = best;
    if (this.el.results.classList.contains('open')) this._renderClipBox();
    if (this.el.clipStudio.classList.contains('open')) this.openClipStudio();
  }

  openClipStudio() {
    const best = this.clipBest || this.clip?.best;
    if (!best?.url) {
      this.toast('No clip yet — catch something big first');
      return;
    }
    this.el.clipVideo.src = best.url;
    this.el.clipVideo.muted = true;
    this.el.clipVideo.play?.().catch(() => {});
    this.el.clipTitle.textContent = best.meta?.caption || 'That happened';
    const size = best.blob ? `${(best.blob.size / 1024 / 1024).toFixed(1)} MB` : '';
    this.el.clipMeta.textContent = `${best.type?.includes('mp4') ? 'MP4' : 'WEBM'} · ${size} · 9:16`;
    $('btnClipShare').hidden = !(navigator.canShare && best.blob && navigator.canShare({ files: [new File([best.blob], 'clip.webm', { type: best.blob.type })] }));
    this.openSheet('clipStudio');
  }

  /* ------------------------------------------------------------------ share */

  openShare() {
    const run = this.currentRun;
    if (!run) return;
    const canvas = this.shareCard.render(run);
    this.el.shareCardImg.src = canvas.toDataURL('image/png');
    $('shareHeadline').textContent = `Rank ${run.rank}. ${RANK_TITLES[run.rank]}.`;
    this.el.shareLink.textContent = this.shareCard.challengeUrl(run).replace(/^https:\/\//, '');
    this.openSheet('share');
  }

  async downloadCard() {
    const run = this.currentRun;
    if (!run) return;
    const canvas = this.shareCard.render(run);
    const ok = await this.shareCard.download(canvas, `incoming-${run.score}.png`);
    this.toast(ok ? 'Card saved' : 'Could not save the card');
  }

  async copyChallenge() {
    const text = this.shareCard.text(this.currentRun);
    try {
      await navigator.clipboard.writeText(text);
      this.toast('Challenge copied');
    } catch {
      this.toast('Copy failed — long-press the link instead');
    }
  }

  async shareNative() {
    const run = this.currentRun;
    if (!run || !navigator.share) return;
    try {
      const card = this.shareCard.render(run);
      const blob = await new Promise((res) => card.toBlob(res, 'image/png'));
      const file = blob ? new File([blob], `incoming-${run.score}.png`, { type: 'image/png' }) : null;
      if (file && navigator.canShare?.({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: 'INCOMING',
          text: this.shareCard.text(run),
        });
      } else {
        await navigator.share({
          title: 'INCOMING',
          text: this.shareCard.text(run),
          url: this.shareCard.challengeUrl(run),
        });
      }
    } catch { /* cancelled */ }
  }

  /* ------------------------------------------------------------------- clip */

  downloadClip() {
    const best = this.clipBest || this.clip?.best;
    if (!best?.blob) { this.toast('No clip yet'); return; }
    const ext = best.type?.includes('mp4') ? 'mp4' : 'webm';
    const a = document.createElement('a');
    a.href = best.url;
    a.download = `incoming-${this.currentRun?.score || 'clip'}.${ext}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    this.toast('Clip saved');
  }

  async shareClip() {
    const best = this.clipBest || this.clip?.best;
    if (!best?.blob || !navigator.share) return;
    const ext = best.type?.includes('mp4') ? 'mp4' : 'webm';
    const file = new File([best.blob], `incoming.${ext}`, { type: best.blob.type || 'video/webm' });
    try {
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: 'INCOMING', text: 'Catch it, or duck. #INCOMING' });
      } else {
        await navigator.share({ title: 'INCOMING', text: this.clipCaptionText() });
      }
    } catch { /* cancelled */ }
  }

  clipCaptionText() {
    const best = this.clipBest || this.clip?.best;
    const cap = best?.meta?.caption || 'Caught something ridiculous';
    return `${cap}. Think you can catch more? ${this.shareCard.challengeUrl(this.currentRun)} #INCOMING`;
  }

  async copyClipCaption() {
    try {
      await navigator.clipboard.writeText(this.clipCaptionText());
      this.toast('Caption copied');
    } catch {
      this.toast('Copy failed');
    }
  }

  /* ------------------------------------------------------------------ sheets */

  openSheet(id) {
    const el = $(id);
    if (!el) return;
    el.classList.add('open');
  }

  closeSheet(id) {
    const el = $(id);
    if (!el) return;
    el.classList.remove('open');
    if (id === 'clipStudio') {
      try { this.el.clipVideo.pause(); } catch { /* ignore */ }
    }
    if (id === 'results') {
      try { this.el.clipPreview.pause(); } catch { /* ignore */ }
    }
  }

  openHow() { this.openSheet('how'); }

  showPause() {
    this.setSwitch($('swSound'), this.save.settings.sound !== false);
    this.setSwitch($('swMotion'), this.save.settings.motion === true);
    this.setSwitch($('swClips'), this.save.settings.clips !== false);
    this.openSheet('pause');
  }

  hidePause() { this.closeSheet('pause'); }

  /* ------------------------------------------------------------------ misc */

  setSwitch(el, on) {
    if (!el) return;
    el.setAttribute('aria-pressed', on ? 'true' : 'false');
  }

  toggleSound() {
    this.save.settings.sound = !(this.save.settings.sound !== false);
    this.persist(this.save);
    this.audio.setEnabled(this.save.settings.sound);
    this.updateSoundButton();
    this.setSwitch($('swSound'), this.save.settings.sound);
  }

  updateSoundButton() {
    const b = $('btnSound');
    if (!b) return;
    b.setAttribute('aria-pressed', this.save.settings.sound !== false ? 'true' : 'false');
  }

  async toggleFullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch { /* not supported */ }
  }

  toast(msg) {
    const t = $('toast');
    if (!t) return;
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => t.classList.remove('show'), 2200);
  }
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}
