// The iPhone's line to a launch monitor, Bluetooth or Wi-Fi (ios/App/App/MonitorLinkPlugin.swift). It carries bytes; what they mean is read in
// src/monitors. A browser has no such line.
import { hex, unhex } from '../monitors/bytes.js';

const plugin = () => { const C = globalThis.window?.Capacitor; return C && typeof C.isNativePlatform === 'function' && C.isNativePlatform() ? C.Plugins?.MonitorLink || null : null; };
let ears = null, found = null, line = null;
/** The phone tells everyone; only the one that asked last is listening */
const listen = (P) => (ears ||= Promise.all([P.addListener('found', (e) => found?.(e)), P.addListener('data', (e) => line?.data(unhex(e.hex || ''), e.ch || '')), P.addListener('gone', (e) => line?.gone(e?.why || 'lost'))]));

/** scan({ names, services }, found) stopScan() open(to, { data(bytes, channel), gone(why) }) send(bytes, channel) close(), or null where there is none. Errors have a code: denied, off, missing, timeout. */
export function nativeLink() {
  const P = plugin(); if (!P) return null;
  return {
    async scan(q, on) { await listen(P); found = on; await P.scan(q); }, async stopScan() { found = null; await P.stopScan(); },
    async open(to, on) { await listen(P); line = on; await P.open(to); }, send(b, ch) { P.send({ ch, hex: hex(b) }).catch(() => {}); }, async close() { line = null; await P.close(); },
  };
}
