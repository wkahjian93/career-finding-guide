/* Runs server/Code.gs in Node with in-memory stand-ins for the Google services it uses,
   so the real server code can be tested locally. Nothing here is published. */
const fs = require('fs'), path = require('path'), vm = require('vm'), crypto = require('crypto');

function load(props = {}, opts = {}) {
  const books = {};
  const toCell = v => typeof v === 'string' && v[0] === "'" ? v.slice(1) : v;
  function makeSheet(book, name) {
    const data = [];
    const width = () => data.reduce((n, r) => Math.max(n, r.length), 0);
    const pad = r => { while (r.length < width()) r.push(''); return r; };
    const sheet = {
      name, data,
      getLastColumn: () => width(),
      getRange: (row, col, nr, nc) => ({
        getValues: () => Array.from({length: nr}, (_, i) => Array.from({length: nc}, (_, j) => (data[row - 1 + i] || [])[col - 1 + j] ?? '')),
        setValues: vals => vals.forEach((r, i) => { const t = data[row - 1 + i] || (data[row - 1 + i] = []); r.forEach((v, j) => { t[col - 1 + j] = toCell(v); }); })
      }),
      getDataRange: () => ({getValues: () => data.map(r => pad(r.slice()))}),
      appendRow: r => data.push(r.map(toCell)),
      deleteRow: n => data.splice(n - 1, 1),
      setFrozenRows() {},
      getParent: () => book
    };
    return sheet;
  }
  function makeBook(name) {
    const id = 'book' + Object.keys(books).length, sheets = [];
    const book = {
      getId: () => id, getUrl: () => 'https://sheet/' + id, getName: () => name,
      getSheets: () => sheets,
      getSheetByName: n => sheets.find(s => s.name === n) || null,
      insertSheet: n => { const s = makeSheet(book, n); sheets.push(s); return s; }
    };
    sheets.push(makeSheet(book, 'Sheet1'));
    books[id] = book;
    return book;
  }
  const cache = {};
  const ctx = {
    console: {log() {}, warn() {}, error: (...a) => process.env.GAS_LOG && console.error(...a)},
    Date, JSON, Math, String, Number, Array, Object, isNaN, Error,
    PropertiesService: {getScriptProperties: () => ({getProperty: k => props[k] ?? null, setProperty: (k, v) => { props[k] = String(v); }})},
    CacheService: {getScriptCache: () => ({get: k => cache[k] ?? null, put: (k, v) => { cache[k] = v; }})},
    LockService: {getScriptLock: () => ({waitLock() {}, releaseLock() {}})},
    ContentService: {MimeType: {JSON: 'json'}, createTextOutput: t => ({setMimeType: () => t})},
    Utilities: {
      DigestAlgorithm: {SHA_256: 'sha256'}, Charset: {UTF_8: 'utf8'},
      computeDigest: (alg, s) => Array.from(crypto.createHash('sha256').update(s, 'utf8').digest()).map(b => b > 127 ? b - 256 : b),
      getUuid: () => crypto.randomUUID(), sleep() {},
      formatDate: d => new Date(d.getTime() + 8 * 3600e3).toISOString().slice(0, 10)
    },
    UrlFetchApp: {fetch: opts.fetch || (() => { throw new Error('no internet in tests'); })},   // REDEFINE Login stand-in when a test gives one
    SpreadsheetApp: {create: makeBook, openById: id => { if (!books[id]) throw new Error('no book'); return books[id]; }}
  };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'server', 'Code.gs'), 'utf8'), ctx);
  const call = q => JSON.parse(ctx.doPost({postData: {contents: JSON.stringify(q)}}));
  return {call, ctx, props, books, cache};
}

module.exports = {load};
