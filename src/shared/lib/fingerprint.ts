const STORAGE_KEY = 'puddu_pic_fingerprint';

export function createFingerprintId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }

  const bytes = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

const FINGERPRINT_RE = /^[A-Za-z0-9._:-]+$/;

function isUsableFingerprint(value: string) {
  return value.length > 0 && value.length <= 200 && FINGERPRINT_RE.test(value);
}

export function ensureFingerprint(): string {
  try {
    const existing = localStorage.getItem(STORAGE_KEY);
    if (existing && isUsableFingerprint(existing)) return existing;
    const id = createFingerprintId();
    localStorage.setItem(STORAGE_KEY, id);
    return id;
  } catch {
    return createFingerprintId();
  }
}
