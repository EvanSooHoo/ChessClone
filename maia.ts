import type { Chess } from 'chess.js';
import { maiaInput } from './maia-policy';

type WebViewBridge = { injectJavaScript: (script: string) => void };
type Waiter = { resolve: (view: WebViewBridge) => void; reject: (error: Error) => void; timer: ReturnType<typeof setTimeout> };
type Pending = { resolve: (uci: string) => void; reject: (error: Error) => void; timer: ReturnType<typeof setTimeout> };

let webView: WebViewBridge | null = null;
let runtimeLoaded = false;
let runtimeError: Error | null = null;
let sequence = 0;
const waiters = new Set<Waiter>();
const requests = new Map<string, Pending>();

function rejectAll(error: Error) {
  for (const waiter of waiters) {
    clearTimeout(waiter.timer);
    waiter.reject(error);
  }
  waiters.clear();
  for (const [id, pending] of requests) {
    clearTimeout(pending.timer);
    pending.reject(error);
    requests.delete(id);
  }
}

export function attachMaiaWebView(view: WebViewBridge | null) {
  webView = view;
  runtimeLoaded = false;
  runtimeError = null;
  if (!view) rejectAll(new Error('Maia runtime view was closed.'));
}

export function handleMaiaWebViewError(message: string) {
  runtimeLoaded = false;
  runtimeError = new Error(message || 'Could not load Maia on this device.');
  rejectAll(runtimeError);
}

export function handleMaiaWebViewMessage(raw: string) {
  let message: { type?: string; requestId?: string; uci?: string; message?: string };
  try {
    message = JSON.parse(raw);
  } catch {
    handleMaiaWebViewError('Maia runtime returned an unreadable response.');
    return;
  }

  if (message.type === 'loaded') {
    runtimeLoaded = true;
    runtimeError = null;
    for (const waiter of waiters) {
      clearTimeout(waiter.timer);
      if (webView) waiter.resolve(webView);
      else waiter.reject(new Error('Maia runtime view is unavailable.'));
    }
    waiters.clear();
    return;
  }

  const error = message.type === 'error' ? new Error(message.message || 'Maia inference failed.') : null;
  if (!message.requestId) {
    if (error) handleMaiaWebViewError(error.message);
    return;
  }

  const pending = requests.get(message.requestId);
  if (!pending) return;
  clearTimeout(pending.timer);
  requests.delete(message.requestId);
  if (error) pending.reject(error);
  else if (message.type === 'result' && message.uci) pending.resolve(message.uci);
  else pending.reject(new Error('Maia runtime returned an incomplete response.'));
}

function waitForRuntime(): Promise<WebViewBridge> {
  if (runtimeError) return Promise.reject(runtimeError);
  if (runtimeLoaded && webView) return Promise.resolve(webView);
  return new Promise((resolve, reject) => {
    const waiter: Waiter = {
      resolve,
      reject,
      timer: setTimeout(() => {
        waiters.delete(waiter);
        reject(new Error('Maia on-device runtime did not finish loading.'));
      }, 120000),
    };
    waiters.add(waiter);
  });
}

export async function maiaBestMove(chess: Chess, elo: number) {
  const view = await waitForRuntime();
  const { tokens, moves } = maiaInput(chess);
  const requestId = String(++sequence);

  return new Promise<string>((resolve, reject) => {
    const pending: Pending = {
      resolve,
      reject,
      timer: setTimeout(() => {
        requests.delete(requestId);
        reject(new Error('Maia inference timed out. Please retry.'));
      }, 180000),
    };
    requests.set(requestId, pending);

    try {
      const payload = JSON.stringify({ requestId, tokens: Array.from(tokens), moves, elo });
      view.injectJavaScript('window.__maiaRun(' + payload + '); true;');
    } catch (error) {
      clearTimeout(pending.timer);
      requests.delete(requestId);
      reject(error instanceof Error ? error : new Error(String(error)));
    }
  });
}