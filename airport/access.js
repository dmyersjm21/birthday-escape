// The invitation and airport pass use the same browser credential.
window.passAccess = (() => {
  const airport = new URL('.', document.currentScript.src);
  const expiresAt = Date.parse('2026-12-02T16:30:00-05:00');
  const expired = () => Date.now() >= expiresAt;
  function assertOpen() {
    if (expired()) throw Error('Boarding pass access has ended.');
  }
  async function passwordKey(password) {
    assertOpen();
    const response = await fetch('https://api.github.com/repos/dmyersjm21/birthday-escape/releases/tags/airport-check-in-2026', {cache:'no-store', credentials:'omit', referrerPolicy:'no-referrer'});
    if (!response.ok) throw Error('Pass unavailable');
    const release = await response.json();
    const packet = bytes(release.body.trim());
    const input = new TextEncoder().encode(password.trim().toLowerCase());
    const material = await crypto.subtle.importKey('raw', input, 'PBKDF2', false, ['deriveKey']);
    const wrapper = await crypto.subtle.deriveKey({name:'PBKDF2', hash:'SHA-256', salt:packet.slice(0,16), iterations:1200000}, material, {name:'AES-GCM', length:256}, false, ['unwrapKey']);
    assertOpen();
    return crypto.subtle.unwrapKey('raw', packet.slice(28), wrapper, {name:'AES-GCM', iv:packet.slice(16,28)}, 'AES-GCM', false, ['decrypt']);
  }
  function openStore() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open('tal-airport-2026', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('access');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }
  async function storedKey(key) {
    const db = await openStore();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('access', key ? 'readwrite' : 'readonly');
      const store = tx.objectStore('access');
      const request = key ? store.put(key, 'boarding') : store.get('boarding');
      tx.oncomplete = () => { db.close(); resolve(request.result); };
      tx.onabort = () => { db.close(); reject(tx.error || Error('Storage unavailable')); };
    });
  }
  function bytes(encoded) {
    return Uint8Array.from(atob(encoded), c => c.charCodeAt(0));
  }
  function importCode(code) {
    if (!/^[A-Za-z0-9_-]{22}$/.test(code)) throw Error('Invalid code');
    const raw = bytes(code.replace(/-/g, '+').replace(/_/g, '/') + '==');
    return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']);
  }
  async function decrypt(file, key) {
    assertOpen();
    const url = new URL(file, airport);
    let response;
    try {
      response = await fetch(url);
      if (!response.ok) throw Error('Pass unavailable');
    } catch (error) {
      response = window.caches && await caches.match(url);
      if (!response) throw error;
    }
    const packet = new Uint8Array(await response.arrayBuffer());
    assertOpen();
    return crypto.subtle.decrypt({name:'AES-GCM', iv:packet.slice(0,12)}, key, packet.slice(12));
  }
  async function readPass(key) {
    return JSON.parse(new TextDecoder().decode(await decrypt('document.bin', key)));
  }
  return {storedKey, bytes, importCode, decrypt, readPass, passwordKey, expiresAt, expired};
})();