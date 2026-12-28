import React, { useCallback, useState } from 'react';
import { requireNativeComponent, StyleSheet, type ViewProps } from 'react-native';
import { attachStockfishWebView, handleStockfishMessage } from './stockfish';

type NativeStockfishProps = ViewProps & {
  html: string;
  command: string;
  onMessage: (event: { nativeEvent: { data: string } }) => void;
};

const NativeStockfishWebView = requireNativeComponent<NativeStockfishProps>('StockfishWebView');

const RUNNER = `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><script>
(function () {
  function send(value) { window.ReactNativeWebView.postMessage(JSON.stringify(value)); }
  var engine;
  var ready = false;
  var active = null;
  var last = { cp: null, mate: null, depth: 0 };
  var queue = [];

  function runNext() {
    if (!ready || active || !queue.length) return;
    active = queue.shift();
    last = { cp: null, mate: null, depth: 0 };
    var position = 'position fen ' + active.initialFen;
    if (active.moves.length) position += ' moves ' + active.moves.join(' ');
    engine.postMessage(position);
    engine.postMessage('go movetime ' + active.moveTime);
  }

  try {
    engine = new Worker('stockfish-19-lite-single.js');
    engine.onmessage = function (event) {
      String(event.data).split('\\n').forEach(function (line) {
        line = line.trim();
        if (line === 'uciok') {
          engine.postMessage('setoption name Threads value 1');
          engine.postMessage('setoption name Hash value 32');
          engine.postMessage('isready');
        } else if (line === 'readyok' && !ready) {
          ready = true;
          send({ type: 'ready' });
          runNext();
        } else if (active && line.indexOf('info ') === 0) {
          var score = line.match(/\\bscore (cp|mate) (-?\\d+)/);
          if (score && !/lowerbound|upperbound/.test(line)) {
            last.cp = score[1] === 'cp' ? Number(score[2]) : null;
            last.mate = score[1] === 'mate' ? Number(score[2]) : null;
            last.depth = Number((line.match(/\\bdepth (\\d+)/) || [])[1] || 0);
          }
        } else if (active && line.indexOf('bestmove ') === 0) {
          var finished = active;
          active = null;
          send({ type: 'result', id: finished.id, cp: last.cp, mate: last.mate, depth: last.depth, bestMove: line.split(' ')[1] || '' });
          runNext();
        }
      });
    };
    engine.onerror = function (event) {
      var detail = event && (event.message || event.filename || event.type);
      send({ type: 'error', message: 'Stockfish worker failed to load' + (detail ? ': ' + detail : '.') });
    };
    engine.onmessageerror = function (event) {
      send({ type: 'error', message: 'Stockfish worker message failed: ' + (event && event.type || 'unknown error') });
    };
    window.__stockfishSearch = function (request) { queue.push(request); runNext(); };
    engine.postMessage('uci');
  } catch (error) {
    send({ type: 'error', message: 'Stockfish startup failed: ' + String(error) });
  }
})();
</script></body></html>`;

export function StockfishWebView() {
  const [command, setCommand] = useState('');
  const sendToEngine = useCallback((script: string) => setCommand(script), []);
  const onMessage = useCallback((event: { nativeEvent: { data: string } }) => {
    handleStockfishMessage(event.nativeEvent.data);
  }, []);

  React.useEffect(() => {
    attachStockfishWebView({ injectJavaScript: sendToEngine });
    return () => attachStockfishWebView(null);
  }, [sendToEngine]);

  return (
    <NativeStockfishWebView
      html={RUNNER}
      command={command}
      onMessage={onMessage}
      style={styles.runtime}
    />
  );
}

const styles = StyleSheet.create({
  runtime: { position: 'absolute', left: 0, top: 0, width: 2, height: 2, opacity: 0.01 },
});
