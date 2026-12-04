/*
 * EP Analitico - DAM Lab (isolated observer)
 * Pure functions only: no network, storage, timers, Supabase or TiDB writes.
 * Input candles: [{time, open, high, low, close, volume}] oldest -> newest.
 * This module does not alter or feed the five official motors.
 */
(function (root) {
  "use strict";

  const num = (v) => Number.isFinite(Number(v)) ? Number(v) : 0;
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const avg = (a) => a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0;

  function sma(values, period) {
    if (values.length < period) return null;
    return avg(values.slice(-period));
  }
  function rsi(closes, period = 7) {
    if (closes.length <= period) return null;
    let gain = 0, loss = 0;
    for (let i = closes.length - period; i < closes.length; i++) {
      const d = closes[i] - closes[i - 1];
      if (d > 0) gain += d; else loss -= d;
    }
    if (loss === 0) return 100;
    const rs = (gain / period) / (loss / period);
    return 100 - 100 / (1 + rs);
  }
  function cci(candles, period = 9) {
    if (candles.length < period) return null;
    const tp = candles.map(c => (num(c.high) + num(c.low) + num(c.close)) / 3);
    const slice = tp.slice(-period), mean = avg(slice);
    const md = avg(slice.map(x => Math.abs(x - mean)));
    return md === 0 ? 0 : (slice[slice.length - 1] - mean) / (0.015 * md);
  }
  function kdj(candles, period = 9) {
    if (candles.length < period + 2) return null;
    let k = 50, d = 50;
    for (let i = Math.max(period - 1, candles.length - 20); i < candles.length; i++) {
      const w = candles.slice(i - period + 1, i + 1);
      const hh = Math.max(...w.map(c => num(c.high)));
      const ll = Math.min(...w.map(c => num(c.low)));
      const rsv = hh === ll ? 50 : 100 * (num(candles[i].close) - ll) / (hh - ll);
      k = (2 * k + rsv) / 3;
      d = (2 * d + k) / 3;
    }
    return { k, d, j: 3 * k - 2 * d };
  }
  function obv(values) {
    let out = [0];
    for (let i = 1; i < values.length; i++) {
      const prev = out[out.length - 1], a = values[i - 1], b = values[i];
      out.push(prev + (b.close > a.close ? num(b.volume) : b.close < a.close ? -num(b.volume) : 0));
    }
    return out;
  }
  function atr(candles, period = 14) {
    if (candles.length <= period) return null;
    const tr = [];
    for (let i = 1; i < candles.length; i++) {
      const c = candles[i], p = candles[i - 1].close;
      tr.push(Math.max(num(c.high) - num(c.low), Math.abs(num(c.high) - num(p)), Math.abs(num(c.low) - num(p))));
    }
    return avg(tr.slice(-period));
  }
  function ema(values, period) {
    if (values.length < period) return null;
    const alpha = 2 / (period + 1);
    let v = avg(values.slice(0, period));
    for (let i = period; i < values.length; i++) v = values[i] * alpha + v * (1 - alpha);
    return v;
  }
  function macd(closes) {
    const fast = ema(closes, 12), slow = ema(closes, 26);
    if (fast == null || slow == null) return null;
    return fast - slow;
  }
  function snapshot(candles) {
    const closes = candles.map(c => num(c.close));
    const obvs = obv(candles);
    const obvNow = obvs[obvs.length - 1] || 0;
    const obvPrev = obvs.length > 6 ? obvs[obvs.length - 6] : obvNow;
    return {
      price: closes[closes.length - 1],
      rsi: rsi(closes, 7), cci: cci(candles, 9), kdj: kdj(candles, 9),
      atr: atr(candles, 14), macd: macd(closes),
      obvSlope: obvNow - obvPrev,
      closeSlope: closes.length > 6 ? closes[closes.length - 1] - closes[closes.length - 6] : 0,
      closes
    };
  }
  function evaluate(candles, timeframe = "unknown") {
    if (!Array.isArray(candles) || candles.length < 40) {
      return { ready: false, reason: "Insufficient candles: minimum 40", timeframe };
    }
    const s = snapshot(candles);
    const prev = snapshot(candles.slice(0, -1));
    if ([s.rsi, s.cci, s.kdj, s.atr, prev.rsi, prev.cci, prev.kdj].some(v => v == null)) {
      return { ready: false, reason: "Indicators not ready", timeframe };
    }

    // DAM-1: early trend impulse. Avoid requiring overbought/oversold extremes.
    const up = [
      s.rsi > 50 && s.rsi - prev.rsi >= 1.0,
      s.cci > 0 && s.cci - prev.cci >= 12,
      s.kdj.k > s.kdj.d && s.kdj.k - prev.kdj.k > 0,
      s.obvSlope > 0,
      s.closeSlope > 0
    ].filter(Boolean).length;
    const down = [
      s.rsi < 50 && prev.rsi - s.rsi >= 1.0,
      s.cci < 0 && prev.cci - s.cci <= -12,
      s.kdj.k < s.kdj.d && s.kdj.k - prev.kdj.k < 0,
      s.obvSlope < 0,
      s.closeSlope < 0
    ].filter(Boolean).length;

    // DAM-2: exhaustion/reversal. Requires a prior extreme and a turn back.
    const longExhaustion = [
      prev.rsi >= 68 && s.rsi < prev.rsi,
      prev.cci >= 100 && s.cci < prev.cci,
      prev.kdj.k >= 80 && s.kdj.k < prev.kdj.k && s.kdj.k < s.kdj.d,
      s.closeSlope < 0,
      s.macd != null && s.macd < 0
    ].filter(Boolean).length;
    const shortExhaustion = [
      prev.rsi <= 32 && s.rsi > prev.rsi,
      prev.cci <= -100 && s.cci > prev.cci,
      prev.kdj.k <= 20 && s.kdj.k > prev.kdj.k && s.kdj.k > s.kdj.d,
      s.closeSlope > 0,
      s.macd != null && s.macd > 0
    ].filter(Boolean).length;

    const event = (id, direction, score, threshold, label) => ({
      experiment: id, direction, score, threshold, label,
      confirmed: score >= threshold, timeframe,
      price: s.price, indicators: {
        rsi: +s.rsi.toFixed(2), cci: +s.cci.toFixed(2),
        k: +s.kdj.k.toFixed(2), d: +s.kdj.d.toFixed(2),
        j: +(s.kdj.j).toFixed(2), macd: s.macd == null ? null : +s.macd.toFixed(6),
        obvSlope: s.obvSlope, atr: +s.atr.toFixed(8)
      }
    });
    return {
      ready: true, timeframe, price: s.price,
      dam1: {
        buy: event("DAM-1", "BUY", up, 4, "Early upward impulse"),
        sell: event("DAM-1", "SELL", down, 4, "Early downward impulse")
      },
      dam2: {
        sell: event("DAM-2", "SELL", longExhaustion, 3, "Possible bullish-trend exhaustion"),
        buy: event("DAM-2", "BUY", shortExhaustion, 3, "Possible bearish-trend exhaustion")
      },
      note: "Research observation only; not an order or a guarantee of reversal."
    };
  }

  const api = { evaluate, indicators: { rsi, cci, kdj, atr, macd } };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.EPDAMLab = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
