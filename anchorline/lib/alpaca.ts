// Alpaca PAPER trading only. The base URL is hard-coded to the paper endpoint so this build can never
// touch a live account, whatever keys are configured.
const TRADE = "https://paper-api.alpaca.markets";
const DATA = "https://data.alpaca.markets";

export const hasAlpaca = () => !!(process.env.ALPACA_KEY_ID && process.env.ALPACA_SECRET_KEY);

function headers() {
  return {
    "APCA-API-KEY-ID": process.env.ALPACA_KEY_ID || "",
    "APCA-API-SECRET-KEY": process.env.ALPACA_SECRET_KEY || "",
    "Content-Type": "application/json",
  };
}

async function call(base: string, path: string, init: RequestInit = {}) {
  const r = await fetch(base + path, { ...init, headers: headers(), cache: "no-store" });
  const text = await r.text();
  if (!r.ok) throw new Error(`Alpaca ${init.method || "GET"} ${path} → ${r.status}: ${text.slice(0, 200)}`);
  return text ? JSON.parse(text) : null;
}

export type Account = { equity: string; cash: string; buying_power: string; long_market_value: string; last_equity: string; status: string; trading_blocked: boolean };
export type Position = { symbol: string; qty: string; avg_entry_price: string; current_price: string; market_value: string; unrealized_plpc: string; unrealized_pl: string; lastday_price: string };

export const account = (): Promise<Account> => call(TRADE, "/v2/account");
export const positions = (): Promise<Position[]> => call(TRADE, "/v2/positions");
export const clock = (): Promise<{ is_open: boolean; next_open: string; next_close: string; timestamp: string }> => call(TRADE, "/v2/clock");
export const calendar = (start: string, end: string): Promise<{ date: string; open: string; close: string }[]> =>
  call(TRADE, `/v2/calendar?start=${start}&end=${end}`);
export const asset = (symbol: string) => call(TRADE, `/v2/assets/${encodeURIComponent(symbol)}`).catch(() => null);
export const orders = (status = "all", limit = 200) => call(TRADE, `/v2/orders?status=${status}&limit=${limit}&direction=desc`);
export const order = (id: string) => call(TRADE, `/v2/orders/${id}`);
export const portfolioHistory = () => call(TRADE, `/v2/account/portfolio/history?period=1M&timeframe=1D`).catch(() => null);

export async function buy(symbol: string, qty: number, clientId: string) {
  return call(TRADE, "/v2/orders", {
    method: "POST",
    body: JSON.stringify({ symbol, qty: String(qty), side: "buy", type: "market", time_in_force: "day", client_order_id: clientId }),
  });
}

export async function sell(symbol: string, qty: number, clientId: string) {
  return call(TRADE, "/v2/orders", {
    method: "POST",
    body: JSON.stringify({ symbol, qty: String(qty), side: "sell", type: "market", time_in_force: "day", client_order_id: clientId }),
  });
}

export async function cancelOpenOrders(symbol: string) {
  const open = await call(TRADE, `/v2/orders?status=open&symbols=${encodeURIComponent(symbol)}`);
  for (const o of open || []) await call(TRADE, `/v2/orders/${o.id}`, { method: "DELETE" }).catch(() => null);
}

export async function closePosition(symbol: string) {
  await cancelOpenOrders(symbol);
  return call(TRADE, `/v2/positions/${encodeURIComponent(symbol)}`, { method: "DELETE" });
}

// Latest trade + previous close from the free IEX feed.
export async function snapshot(symbol: string): Promise<{ price: number; prevClose: number; dayOpen: number } | null> {
  try {
    const s = await call(DATA, `/v2/stocks/${encodeURIComponent(symbol)}/snapshot?feed=iex`);
    const price = s?.latestTrade?.p || s?.minuteBar?.c || s?.dailyBar?.c;
    return { price, prevClose: s?.prevDailyBar?.c || price, dayOpen: s?.dailyBar?.o || price };
  } catch {
    return null;
  }
}

export async function spyChangeSince(date: string): Promise<number | null> {
  try {
    const b = await call(DATA, `/v2/stocks/SPY/bars?timeframe=1Day&start=${date}&feed=iex&limit=30`);
    const bars = b?.bars || [];
    if (bars.length < 1) return null;
    const first = bars[0].o;
    const s = await snapshot("SPY");
    return s ? s.price / first - 1 : null;
  } catch {
    return null;
  }
}

export async function news(sinceIso: string) {
  const r = await call(DATA, `/v1beta1/news?start=${encodeURIComponent(sinceIso)}&limit=50&sort=desc&include_content=false`);
  return (r?.news || []) as { id: number; headline: string; summary: string; url: string; symbols: string[]; created_at: string; source: string; author: string }[];
}
