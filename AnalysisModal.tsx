import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Chess, type Color } from 'chess.js';
import { evaluatePosition } from './stockfish';

type Position = { cp: number; mate: number | null; white: number; bestMove: string; depth: number };
type MoveResult = { loss: number; accuracy: number; label: string };
type Props = { visible: boolean; pgn: string; onClose: () => void; onReviewPly: (ply: number) => void };

function winPercent(cp: number) { return 100 / (1 + Math.exp(-0.00368208 * cp)); }
function reviewMove(before: Position, after: Position, color: Color): MoveResult {
  const loss = Math.max(0, (before.white - after.white) * (color === 'w' ? 1 : -1));
  const accuracy = Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * loss) - 3.1669));
  const label = loss < 1 ? 'Excellent' : loss < 3 ? 'Good' : loss < 8 ? 'Inaccuracy' : loss < 15 ? 'Mistake' : 'Blunder';
  return { loss, accuracy, label };
}

export function AnalysisModal({ visible, pgn, onClose, onReviewPly }: Props) {
  const { width } = useWindowDimensions();
  const [positions, setPositions] = useState<Position[] | null>(null);
  const [reviews, setReviews] = useState<MoveResult[]>([]);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState(0);
  const [moveTime, setMoveTime] = useState(300);
  const [error, setError] = useState('');
  const generation = useRef(0);

  useEffect(() => {
    if (!visible) { generation.current++; setRunning(false); return; }
    setRunning(false);
    setPositions(null);
    setReviews([]);
    setError('');
    setProgress(0);
    return () => { generation.current++; };
  }, [visible, pgn]);

  async function analyze() {
    generation.current++;
    const token = generation.current;
    setRunning(true);
    setProgress(0);
    setError('');
    setPositions(null);
    setReviews([]);
    try {
      const game = new Chess();
      game.loadPgn(pgn);
      const history = game.history({ verbose: true });
      const replay = new Chess(history[0]?.before ?? game.fen());
      const evaluated: Position[] = [];
      for (let ply = 0; ply <= history.length; ply++) {
        if (token !== generation.current) return;
        if (ply) replay.move(history[ply - 1].san);
        let point: Position;
        if (replay.isGameOver()) {
          const cp = replay.isCheckmate() ? (replay.turn() === 'w' ? -100000 : 100000) : 0;
          point = { cp, mate: replay.isCheckmate() ? 0 : null, white: replay.isCheckmate() ? (cp > 0 ? 100 : 0) : 50, bestMove: '', depth: 0 };
        } else {
          const raw = await evaluatePosition(replay, moveTime);
          if (token !== generation.current) return;
          if (raw.cp === null && raw.mate === null) throw new Error('Stockfish returned no evaluation.');
          const sign = replay.turn() === 'w' ? 1 : -1;
          const cp = raw.cp !== null ? raw.cp * sign : (raw.mate! > 0 ? 1 : -1) * sign * 100000;
          point = { cp, mate: raw.mate === null ? null : raw.mate * sign, white: winPercent(cp), bestMove: raw.bestMove, depth: raw.depth };
        }
        evaluated.push(point);
        setProgress(ply + 1);
      }
      if (token !== generation.current) return;
      const scored = history.map((move, index) => reviewMove(evaluated[index], evaluated[index + 1], move.color));
      setPositions(evaluated);
      setReviews(scored);
    } catch (cause) {
      if (token === generation.current) setError(cause instanceof Error ? cause.message : 'Stockfish analysis failed.');
    } finally {
      if (token === generation.current) setRunning(false);
    }
  }

  function cancel() {
    generation.current++;
    setRunning(false);
  }

  const history = useMemo(() => {
    try { const game = new Chess(); game.loadPgn(pgn); return game.history({ verbose: true }); }
    catch { return []; }
  }, [pgn]);
  const graphWidth = Math.max(width - 40, (positions?.length ?? 1) * 14);
  const graph = useMemo(() => positions?.map((point) => ({
    height: Math.max(3, Math.abs(point.white - 50) * 2.25),
    fromTop: point.white >= 50,
    white: point.white,
  })) ?? [], [positions]);

  const accuracy = (color: Color) => {
    const own = reviews.filter((_, index) => history[index]?.color === color);
    return own.length ? own.reduce((sum, item) => sum + item.accuracy, 0) / own.length : null;
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={s.root}>
        <View style={s.header}>
          <View><Text style={s.eyebrow}>ON-DEVICE ENGINE</Text><Text style={s.title}>Game analysis</Text></View>
          <Pressable onPress={onClose}><Text style={s.link}>Done</Text></Pressable>
        </View>
        <ScrollView contentContainerStyle={s.body}>
          <Text style={s.help}>Stockfish 19 evaluates each position locally. The graph shows White’s winning chance; select a move to review it on the board.</Text>
          <View style={s.timeRow}>
            {[150, 300, 600].map((time) => <Pressable key={time} disabled={running} onPress={() => setMoveTime(time)} style={[s.timeButton, moveTime === time && s.timeSelected]}><Text style={[s.timeText, moveTime === time && s.timeTextSelected]}>{time} ms</Text></Pressable>)}
          </View>
          <Pressable style={s.primary} disabled={running || !pgn.trim()} onPress={() => void analyze()}><Text style={s.primaryText}>{running ? `Analyzing ${progress} / ${history.length + 1} positions…` : positions ? 'Analyze again' : 'Analyze with Stockfish'}</Text></Pressable>
          {running && <Pressable style={s.cancel} onPress={cancel}><Text style={s.cancelText}>Cancel analysis</Text></Pressable>}
          {!!error && <Text style={s.error}>{error}</Text>}
          {!!positions && <>
            <Text style={s.sectionTitle}>Evaluation · White’s winning chance</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator>
              <View style={[s.chart, { width: graphWidth }]}>
                <View style={s.centerLine} />
                <View style={s.columns}>{graph.map((point, index) => <View key={index} style={s.column}>
                  <View style={[s.bar, { height: point.height, top: point.fromTop ? undefined : '50%', bottom: point.fromTop ? '50%' : undefined, backgroundColor: point.white >= 50 ? '#6c9654' : '#c47b62' }]} />
                </View>)}</View>
              </View>
            </ScrollView>
            <View style={s.legend}><Text style={s.help}>Black advantage</Text><Text style={s.help}>0</Text><Text style={s.help}>White advantage</Text></View>
            <View style={s.accuracyRow}>
              <View style={s.accuracyCard}><Text style={s.help}>White accuracy</Text><Text style={s.accuracyValue}>{accuracy('w')?.toFixed(1) ?? '—'}{accuracy('w') === null ? '' : '%'}</Text></View>
              <View style={s.accuracyCard}><Text style={s.help}>Black accuracy</Text><Text style={s.accuracyValue}>{accuracy('b')?.toFixed(1) ?? '—'}{accuracy('b') === null ? '' : '%'}</Text></View>
            </View>
            <Text style={s.sectionTitle}>Move review</Text>
            {history.map((move, index) => <Pressable key={index} onPress={() => { onReviewPly(index + 1); onClose(); }} style={s.moveRow}>
              <Text style={s.moveNumber}>{Math.floor(index / 2) + 1}{move.color === 'w' ? '.' : '…'}</Text>
              <Text style={s.moveName}>{move.san}</Text>
              <Text style={s.moveClass}>{reviews[index]?.label}</Text>
              <Text style={s.moveEval}>{positions[index + 1]?.cp > 0 ? '+' : ''}{((positions[index + 1]?.cp ?? 0) / 100).toFixed(1)}</Text>
            </Pressable>)}
            <Text style={s.footer}>Stockfish 19 · GPL-3.0 · Analysis runs on this device. Full license is bundled in the app.</Text>
          </>}
        </ScrollView>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#f6f5ef', paddingTop: 42 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingVertical: 14, backgroundColor: '#fff' },
  eyebrow: { color: '#899080', fontSize: 9, fontWeight: '800', letterSpacing: 1.4 },
  title: { fontSize: 22, fontWeight: '900', color: '#30382e', marginTop: 3 },
  link: { color: '#587a48', fontWeight: '700' },
  body: { padding: 18, paddingBottom: 36, gap: 12 },
  help: { fontSize: 12, color: '#73796e', lineHeight: 18 },
  timeRow: { flexDirection: 'row', gap: 8 },
  timeButton: { flex: 1, padding: 10, backgroundColor: '#fff', borderRadius: 10, alignItems: 'center', borderWidth: 1, borderColor: '#e5e8de' },
  timeSelected: { backgroundColor: '#edf2e7', borderColor: '#78955d' },
  timeText: { fontSize: 12, color: '#68705f', fontWeight: '600' },
  timeTextSelected: { color: '#4f6d3f' },
  primary: { backgroundColor: '#587747', borderRadius: 12, padding: 14, alignItems: 'center' },
  primaryText: { color: '#fff', fontWeight: '800' },
  cancel: { padding: 9, alignItems: 'center' },
  cancelText: { color: '#8b594c', fontWeight: '700' },
  error: { color: '#a33', fontSize: 13 },
  sectionTitle: { color: '#343a31', fontWeight: '800', fontSize: 15, marginTop: 8 },
  chart: { height: 240, backgroundColor: '#fff', borderRadius: 12, overflow: 'hidden' },
  centerLine: { position: 'absolute', top: '50%', left: 0, right: 0, height: 1, backgroundColor: '#c9cec0' },
  columns: { flex: 1, flexDirection: 'row' },
  column: { width: 14, height: '100%', alignItems: 'center', position: 'relative' },
  bar: { position: 'absolute', width: 8, borderRadius: 4 },
  legend: { flexDirection: 'row', justifyContent: 'space-between' },
  accuracyRow: { flexDirection: 'row', gap: 10 },
  accuracyCard: { flex: 1, backgroundColor: '#fff', padding: 13, borderRadius: 11 },
  accuracyValue: { fontSize: 22, fontWeight: '900', color: '#42563a', marginTop: 4 },
  moveRow: { backgroundColor: '#fff', borderRadius: 9, paddingHorizontal: 12, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', gap: 8 },
  moveNumber: { width: 32, color: '#91968b', fontSize: 12 },
  moveName: { width: 54, fontSize: 14, fontWeight: '800', color: '#343a31' },
  moveClass: { flex: 1, fontSize: 12, color: '#5b6e4d', fontWeight: '600' },
  moveEval: { color: '#58694c', fontVariant: ['tabular-nums'], fontSize: 12 },
  footer: { color: '#93988e', fontSize: 10, lineHeight: 15, marginTop: 6 },
});
