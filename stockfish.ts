import type { Chess } from 'chess.js';

type StockfishBridge = { injectJavaScript: (script: string) => void };
export type EngineEvaluation = { cp: number | null; mate: number | null; depth: number; bestMove: string };
type Pending = { resolve: (value: EngineEvaluation) => void; reject: (error: Error) => void; timer: ReturnType<typeof setTimeout> };

let webView: StockfishBridge | null = null;
let ready = false;
let loadError: Error | null = null;
let sequence = 0;
const waiters = new Set<{ resolve: (view: StockfishBridge) => void; reject: (error: Error) => void; timer: ReturnType<typeof setTimeout> }>();
const pending = new Map<string, Pending>();

function rejectAll(error: Error) {
  loadError = error;
  for (const waiter of waiters) { clearTimeout(waiter.timer); waiter.reject(error); }
  waiters.clear();
  for (const request of pending.values()) { clearTimeout(request.timer); request.reject(error); }
  pending.clear();
}

export function attachStockfishWebView(view: StockfishBridge | null) {
  webView = view;
  ready = false;
  loadError = null;
  if (!view) rejectAll(new Error('Stockfish runtime view closed.'));
}

export function handleStockfishError(message: string) {
  ready = false;
  rejectAll(new Error(message || 'Could not start the Stockfish runtime.'));
}

export function handleStockfishMessage(raw: string) {
  let message: { type?: string; id?: string; message?: string; cp?: number | null; mate?: number | null; depth?: number; bestMove?: string };
  try { message = JSON.parse(raw); }
  catch { handleStockfishError('Stockfish runtime returned an unreadable response.'); return; }

  if (message.type === 'ready') {
    ready = true;
    loadError = null;
    for (const waiter of waiters) { clearTimeout(waiter.timer); if (webView) waiter.resolve(webView); else waiter.reject(new Error('Stockfish view is unavailable.')); }
    waiters.clear();
    return;
  }
  if (message.type === 'error') { handleStockfishError(message.message ?? 'Stockfish failed.'); return; }
  if (message.type !== 'result' || !message.id) return;
  const request = pending.get(message.id);
  if (!request) return;
  clearTimeout(request.timer);
  pending.delete(message.id);
  request.resolve({ cp: message.cp ?? null, mate: message.mate ?? null, depth: message.depth ?? 0, bestMove: message.bestMove ?? '' });
}

function waitForEngine(): Promise<StockfishBridge> {
  if (loadError) return Promise.reject(loadError);
  if (ready && webView) return Promise.resolve(webView);
  return new Promise((resolve, reject) => {
    const waiter = { resolve, reject, timer: setTimeout(() => { waiters.delete(waiter); reject(new Error('Stockfish did not finish loading.')); }, 60000) };
    waiters.add(waiter);
  });
}

export async function evaluatePosition(chess: Chess, moveTime = 250): Promise<EngineEvaluation> {
  const view = await waitForEngine();
  const history = chess.history({ verbose: true });
  const initialFen = history[0]?.before ?? chess.fen();
  const moves = history.map((move) => move.from + move.to + (move.promotion ?? ''));
  const id = String(++sequence);
  return new Promise((resolve, reject) => {
    const request: Pending = {
      resolve,
      reject,
      timer: setTimeout(() => { pending.delete(id); reject(new Error('Stockfish analysis timed out.')); }, Math.max(15000, moveTime * 8)),
    };
    pending.set(id, request);
    try {
      const args = JSON.stringify({ id, initialFen, moves, moveTime });
      view.injectJavaScript('window.__stockfishSearch(' + args + '); true;');
    } catch (cause) {
      clearTimeout(request.timer);
      pending.delete(id);
      reject(cause instanceof Error ? cause : new Error(String(cause)));
    }
  });
}
