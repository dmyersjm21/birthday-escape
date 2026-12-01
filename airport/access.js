// The invitation and airport pass use the same browser credential.
window.passAccess = (() => {
  const airport = new URL('.', document.currentScript.src);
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
    return crypto.subtle.decrypt({name:'AES-GCM', iv:packet.slice(0,12)}, key, packet.slice(12));
  }
  async function readPass(key) {
    return JSON.parse(new TextDecoder().decode(await decrypt('document.bin', key)));
  }
  return {storedKey, bytes, importCode, decrypt, readPass};
})();