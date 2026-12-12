/**
 * Meta Horizon Store IAP for the WebXR PWA / TWA build.
 *
 * Uses the Digital Goods API (durable items only — Meta does not support
 * subscriptions in WebXR PWAs). When the service is unavailable (web build),
 * the game falls back to the live server store.
 *
 * SKUs must match the add-on item IDs configured in the Meta Developer Center.
 */

const SERVICE = 'https://quest.meta.com/billing';
const LOCKER_KEY = 'incoming.locker.v1';

const DEFAULT_OWNED = ['gloves-default', 'fx-default', 'clip-default'];
const DEFAULT_EQUIPPED = { gloves: 'gloves-default', fx: 'fx-default', clip: 'clip-default' };

// Keep in sync with incoming/tools/live-server.js COSMETICS.
export const IAP_CATALOG = [
  { id: 'gloves-default', category: 'gloves', name: 'Standard Issue', price: 0, desc: 'Mint left, hazard right. The classic.', colors: { left: '#2aa88f', right: '#d4ae00' }, style: { accent: '#fff6e0', trim: '#0b0e15', metalness: 0.05, roughness: 0.78, emissive: 0 } },
  { id: 'gloves-hazard', category: 'gloves', name: 'Hazard', price: 2.99, desc: 'Safety orange and signal yellow. Impossible to miss.', colors: { left: '#e04a12', right: '#d4ae00' }, style: { accent: '#fff6e0', trim: '#1a0c08', metalness: 0.05, roughness: 0.75, emissive: 0 } },
  { id: 'gloves-chrome', category: 'gloves', name: 'Chrome', price: 2.99, desc: 'Cold steel, clean catches.', colors: { left: '#c3ccdb', right: '#8d9db3' }, style: { accent: '#ffffff', trim: '#20242c', metalness: 0.9, roughness: 0.22, emissive: 0 } },
  { id: 'gloves-gold', category: 'gloves', name: '24K', price: 4.99, desc: 'For the golden-toilet collectors.', colors: { left: '#c99a1a', right: '#e0c060' }, style: { accent: '#fff3c4', trim: '#3a2500', metalness: 0.85, roughness: 0.28, emissive: 0.05 } },
  { id: 'gloves-neon', category: 'gloves', name: 'Neon', price: 2.99, desc: 'Magenta left, mint right, glowing knuckles.', colors: { left: '#e02fb0', right: '#20c9a0' }, style: { accent: '#ffffff', trim: '#12001a', metalness: 0.25, roughness: 0.35, emissive: 0.55 } },
  { id: 'gloves-falcon', category: 'gloves', name: 'Falcon', price: 3.99, desc: 'Desert leather and a gold cuff. For the patient hunter.', colors: { left: '#c49a6c', right: '#8a6a42' }, style: { accent: '#ffc247', trim: '#2a1a10', metalness: 0.1, roughness: 0.78, emissive: 0 } },
  { id: 'gloves-ember', category: 'gloves', name: 'Ember', price: 2.99, desc: 'Burnt orange and furnace gold. Warm to the touch.', colors: { left: '#b8320c', right: '#e0621a' }, style: { accent: '#ffd27a', trim: '#1a0a06', metalness: 0.1, roughness: 0.72, emissive: 0.12 } },
  { id: 'gloves-toxic', category: 'gloves', name: 'Toxic', price: 2.99, desc: 'Radioactive green. Handle with gloves.', colors: { left: '#7ac70c', right: '#3a5f00' }, style: { accent: '#eaff7a', trim: '#0b1405', metalness: 0.15, roughness: 0.5, emissive: 0.35 } },
  { id: 'gloves-royal', category: 'gloves', name: 'Royal', price: 4.99, desc: 'Purple velvet with a gold cuff. Extremely unnecessary.', colors: { left: '#6b3fa0', right: '#3a1f5c' }, style: { accent: '#ffc247', trim: '#120a1a', metalness: 0.35, roughness: 0.4, emissive: 0.05 } },
  { id: 'gloves-glacier', category: 'gloves', name: 'Glacier', price: 2.99, desc: 'Ice blue with a white knuckle line. Cold catches.', colors: { left: '#bfeaff', right: '#7fb8d9' }, style: { accent: '#ffffff', trim: '#0a1a22', metalness: 0.2, roughness: 0.35, emissive: 0.08 } },
  { id: 'gloves-midnight', category: 'gloves', name: 'Midnight', price: 3.99, desc: 'Blackout gloves with a steel knuckle. For the quiet ones.', colors: { left: '#1b2230', right: '#0b0e15' }, style: { accent: '#9fb3ca', trim: '#05070a', metalness: 0.5, roughness: 0.35, emissive: 0 } },
  { id: 'fx-default', category: 'fx', name: 'Sparks', price: 0, desc: 'The standard catch burst.', colors: ['#ffe14d'], count: 18, speed: 3.2 },
  { id: 'fx-confetti', category: 'fx', name: 'Confetti', price: 1.99, desc: 'Every catch is a tiny party.', colors: ['#ff5a1f', '#3cf0c0', '#ffe14d', '#ff3ec8'], count: 32, speed: 4.4 },
  { id: 'fx-gold', category: 'fx', name: 'Bullion', price: 2.99, desc: 'Gold dust when you connect.', colors: ['#ffc247', '#fff6e0'], count: 36, speed: 4.8 },
  { id: 'clip-default', category: 'clip', name: 'Hazard', price: 0, desc: 'The launch clip theme.', accent: '#ffe14d', hazard: '#ff5a1f', paper: '#fff6e0' },
  { id: 'clip-vhs', category: 'clip', name: 'VHS', price: 1.99, desc: 'Mint timecode energy.', accent: '#3cf0c0', hazard: '#0f8f7a', paper: '#d8fff4' },
  { id: 'clip-gold', category: 'clip', name: 'Gold Rush', price: 1.99, desc: 'Warm, loud, expensive-looking.', accent: '#ffc247', hazard: '#8a5a00', paper: '#fff3d0' },
  { id: 'bundle-founder', category: 'bundle', name: "Founder's Crate", price: 9.99, desc: 'Hazard gloves + Bullion FX + Gold Rush clip theme.', grants: ['gloves-hazard', 'fx-gold', 'clip-gold'] },
];

export const iap = {
  available: false,
  service: null,
  owned: new Set(DEFAULT_OWNED),
  equipped: { ...DEFAULT_EQUIPPED },
  details: new Map(),
  lastError: '',
};

function loadLocker() {
  try {
    const raw = localStorage.getItem(LOCKER_KEY);
    if (!raw) return;
    const data = JSON.parse(raw);
    if (Array.isArray(data.owned)) data.owned.forEach((id) => iap.owned.add(id));
    if (data.equipped) iap.equipped = { ...iap.equipped, ...data.equipped };
  } catch { /* ignore */ }
}

function saveLocker() {
  try {
    localStorage.setItem(LOCKER_KEY, JSON.stringify({
      owned: [...iap.owned],
      equipped: iap.equipped,
    }));
  } catch { /* ignore */ }
}

function applyGrants(item) {
  if (!item) return;
  for (const id of item.grants || [item.id]) iap.owned.add(id);
}

function formatPrice(detail, fallback) {
  const p = detail?.price;
  if (p && typeof p === 'object' && p.value != null) {
    const value = Number(p.value);
    return `${p.currency === 'USD' ? '$' : `${p.currency} `}${value.toFixed(2)}`;
  }
  return `$${Number(fallback || 0).toFixed(2)}`;
}

export async function initIAP() {
  iap.available = false;
  iap.lastError = '';
  if (typeof window === 'undefined' || !('getDigitalGoodsService' in window)) return iap;

  try {
    iap.service = await window.getDigitalGoodsService(SERVICE);
  } catch (err) {
    iap.lastError = String(err?.message || err);
    return iap;
  }

  iap.available = true;
  loadLocker();
  await refreshPurchases();
  await refreshDetails();
  return iap;
}

export async function refreshDetails() {
  if (!iap.service) return;
  const skus = IAP_CATALOG.filter((i) => i.price > 0).map((i) => i.id);
  try {
    const details = await iap.service.getDetails(skus);
    for (const d of details || []) iap.details.set(d.itemId, d);
  } catch (err) {
    iap.lastError = String(err?.message || err);
  }
}

export async function refreshPurchases() {
  if (!iap.service) return;
  try {
    const purchases = await iap.service.listPurchases();
    for (const p of purchases || []) {
      const item = IAP_CATALOG.find((i) => i.id === p.itemId);
      applyGrants(item);
    }
    saveLocker();
  } catch (err) {
    iap.lastError = String(err?.message || err);
  }
}

export function storeOut() {
  const items = IAP_CATALOG.map((item) => {
    const detail = iap.details.get(item.id);
    const bundleOwned = item.category === 'bundle'
      && (item.grants || []).every((id) => iap.owned.has(id));
    const owned = item.category === 'bundle' ? bundleOwned : iap.owned.has(item.id);
    const unavailable = item.price > 0 && !owned && !detail;
    return {
      ...item,
      owned,
      unavailable,
      equipped: item.category !== 'bundle' && iap.equipped[item.category] === item.id,
      priceLabel: item.price ? (unavailable ? 'Coming soon' : formatPrice(detail, item.price)) : 'Included',
    };
  });
  const equippedDetail = {};
  for (const cat of ['gloves', 'fx', 'clip']) {
    equippedDetail[cat] = IAP_CATALOG.find((i) => i.id === iap.equipped[cat])
      || IAP_CATALOG.find((i) => i.id === `${cat}-default`);
  }
  return {
    items,
    owned: [...iap.owned],
    equipped: { ...iap.equipped },
    equippedDetail,
    categories: [
      { id: 'gloves', label: 'Gloves', hint: 'Your hands in VR and on stream.' },
      { id: 'fx', label: 'Catch FX', hint: 'The burst when you connect.' },
      { id: 'clip', label: 'Clip Themes', hint: 'The look of your auto-clips.' },
    ],
    provider: 'meta',
    mock: false,
    currency: 'USD',
  };
}

export async function buy(sku) {
  if (!iap.available || !iap.service) return { error: 'iap-unavailable' };
  const item = IAP_CATALOG.find((i) => i.id === sku);
  if (!item) return { error: 'no-sku' };
  if (iap.owned.has(sku) || (item.grants || []).every((id) => iap.owned.has(id))) {
    return { error: 'already-owned' };
  }

  const detail = iap.details.get(sku);
  const currency = detail?.price?.currency || 'USD';
  const value = String(detail?.price?.value || item.price.toFixed(2));
  try {
    const methods = [{ supportedMethods: SERVICE, data: { sku } }];
    const request = new PaymentRequest(methods, {
      total: { label: 'Total', amount: { currency, value } },
    });
    const response = await request.show();
    await response.complete('success');
    applyGrants(item);
    saveLocker();
    return storeOut();
  } catch (err) {
    return { error: 'purchase-cancelled', detail: String(err?.message || err) };
  }
}

export function equip(sku) {
  const item = IAP_CATALOG.find((i) => i.id === sku);
  if (!item || item.category === 'bundle') return { error: 'no-sku' };
  if (!iap.owned.has(sku)) return { error: 'not-owned' };
  iap.equipped[item.category] = sku;
  saveLocker();
  return storeOut();
}

export async function restore() {
  await refreshPurchases();
  await refreshDetails();
  return storeOut();
}

export function isMetaIAP() {
  return iap.available;
}
