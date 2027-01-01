import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, TextInput, Modal, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Chess, type Color } from 'chess.js';
import { evaluatePosition } from './stockfish';

import { Board } from './Board';
import { saveStudy, type Study, type Position } from './SavedAnalysis';

type MoveResult = { loss: number; accuracy: number; label: string };
type Props = { study: Study; onClose: () => void; onExport: (pgn: string) => Promise<void> };

function winPercent(cp: number) { return 100 / (1 + Math.exp(-0.00368208 * cp)); }
function reviewMove(before: Position, after: Position, color: Color): MoveResult {
  const loss = Math.max(0, (before.white - after.white) * (color === 'w' ? 1 : -1));
  const accuracy = Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * loss) - 3.1669));
  const label = loss < 1 ? 'Excellent' : loss < 3 ? 'Good' : loss < 8 ? 'Inaccuracy' : loss < 15 ? 'Mistake' : 'Blunder';
  return { loss, accuracy, label };
}


function decode(pgn: string) {
  const game = new Chess();
  game.loadPgn(pgn);
  const history = game.history({ verbose: true });
  const notes = Array<string>(history.length + 1);
  for (let i = history.length; i >= 0; i--) {
    notes[i] = game.getComment() ?? '';
    if (i) game.undo();
  }
  return { history, notes, start: game.fen(), headers: game.getHeaders() };
}

function scoreText(point: Position) {
  if (point.mate === 0) return 'Checkmate';
  if (point.mate !== null) return (point.mate > 0 ? 'White' : 'Black') + ' mates in ' + Math.abs(point.mate);
  return (point.cp > 0 ? '+' : '') + (point.cp / 100).toFixed(2);
}

export function AnalysisModal({ study, onClose, onExport }: Props) {
  const { width, height } = useWindowDimensions();
  const gameData = useMemo(() => decode(study.pgn), [study.pgn]);
  const { history, start, headers } = gameData;
  const [title, setTitle] = useState(study.title);
  const [notes, setNotes] = useState(gameData.notes);
  const [ply, select] = useState(0);
  const [playing, play] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [saved, setSaved] = useState(!!study.positions);
  const [positions, setPositions] = useState(study.positions);
  const [duration, setDuration] = useState(study.moveTime);
  const [moveTime, setMoveTime] = useState(study.moveTime);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const generation = useRef(0);
  useEffect(() => () => { generation.current++; }, []);
  useEffect(() => {
    if (!playing) return;
    if (ply >= history.length) { play(false); return; }
    const timer = setTimeout(() => select(ply + 1), 950);
    return () => clearTimeout(timer);
  }, [playing, ply, history.length]);
  function jump(index: number) {
    play(false);
    select(Math.max(0, Math.min(index, history.length)));
  }
  const board = useMemo(() => {
    const game = new Chess(ply ? history[ply - 1].before : start);
    if (ply) game.move(history[ply - 1].san);
    return game;
  }, [history, ply, start]);
  function annotatedPgn() {
    const game = new Chess(start);
    for (const [key, value] of Object.entries(headers)) game.setHeader(key, value);
    game.setHeader('Title', title.trim().replace(/["\\\r\n]/g, ' ') || study.title);
    notes.forEach((note, i) => {
      if (i) game.move(history[i - 1].san);
      if (note.trim()) game.setComment(note.replace(/{/g, '[').replace(/}/g, ']'));
    });
    return game.pgn();
  }
  async function persist(points: Position[], ms: number) {
    try {
      await saveStudy({ ...study, title: title.trim() || study.title, pgn: annotatedPgn(),
        positions: points, moveTime: ms, updatedAt: Date.now() });
      setDirty(false);
      setSaved(true);
      setError('');
    } catch { setError('Could not save this analysis. Please try Save changes again.'); setDirty(true); }
  }
  function close() {
    if (!dirty) return onClose();
    Alert.alert('Discard unsaved changes?', 'Your unsaved title and notes will be lost.', [
      { text: 'Keep editing', style: 'cancel' },
      { text: 'Discard', style: 'destructive', onPress: onClose },
    ]);
  }
  const pgn = study.pgn;
  async function analyze() {
    generation.current++;
    const token = generation.current;
    setRunning(true);
    setProgress(0);
    setError('');
    play(false);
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
      setPositions(evaluated);
      scroll.current?.scrollTo({y:0});
      setDuration(moveTime);
      await persist(evaluated, moveTime);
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


  const reviews = positions ? history.map((move, i) => reviewMove(positions[i], positions[i + 1], move.color)) : [];
  const point = positions?.[ply];
  const moveLabel = (i: number) => {
    if (!i) return 'Start';
    const move = history[i - 1];
    return move.before.split(' ')[5] + (move.color === 'w' ? '. ' : '… ') + move.san;
  };
  const accuracy = (color: Color) => {
    const own = reviews.filter((_, index) => history[index]?.color === color);
    return own.length ? own.reduce((sum, item) => sum + item.accuracy, 0) / own.length : null;
  };


  const [chartWidth, setChartWidth] = useState(width - 36);
  const step = (chartWidth - 24) / Math.max(history.length, 1);
  const scrub = (x: number) => jump(Math.round((x - 12) / step));
  return <Modal visible animationType="slide" onRequestClose={close}>
    <View style={s.root}>
      <View style={s.header}>
        <Text style={s.title}>Game analysis</Text>
        <Pressable onPress={close} hitSlop={12}><Text style={s.link}>Done</Text></Pressable>
      </View>
      <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" contentContainerStyle={s.body}>
        <TextInput accessibilityLabel="Game title" style={s.input} value={title} editable={!running}
          placeholder="Game title" onChangeText={v => { setTitle(v); setDirty(true); }} />
        {!positions && <Text style={s.help}>Stockfish saves completed reviews to Saved analysis on this device.</Text>}
        {!positions && <>
          <View style={s.timeRow}>
            {[150, 300, 600].map((time) => <Pressable key={time} disabled={running} onPress={() => setMoveTime(time)} style={[s.timeButton, moveTime === time && s.timeSelected]}><Text style={[s.timeText, moveTime === time && s.timeTextSelected]}>{time} ms</Text></Pressable>)}
          </View>
          <Pressable style={s.primary} disabled={running || !pgn.trim()} onPress={() => void analyze()}><Text style={s.primaryText}>{running ? `Analyzing ${progress} / ${history.length + 1} positions…` : positions ? 'Analyze again' : 'Analyze & save'}</Text></Pressable>
          {running && <Pressable style={s.cancel} onPress={cancel}><Text style={s.cancelText}>Cancel analysis</Text></Pressable>}
          {!!error && <Text style={s.error}>{error}</Text>}

        </>}
        <View style={{alignItems:'center'}}>
          <Board currentChess={board} orientation="w" boardSize={Math.min(width - 48, height * 0.39, 420)} />
        </View>
        <Text style={s.selected}>{moveLabel(ply)}  ·  {ply}/{history.length}{point ? '  ·  ' + scoreText(point) + '  ' + (reviews[ply - 1]?.label ?? '') : ''}</Text>
        <View style={s.timeRow}>
          {['|‹', '‹', playing ? 'Pause' : 'Play', '›', '›|'].map((label,i) =>
            <Pressable key={i} style={s.control} onPress={() => {
              if (i !== 2) jump([0, ply - 1, ply, ply + 1, history.length][i]);
              else { if (ply === history.length) select(0); play(!playing); }
            }}><Text style={s.link}>{label}</Text></Pressable>)}
        </View>
        {positions && point && <>
          <Text style={s.help}>White ↑  ·  {point.white.toFixed(1)}% White winning chance  ·  {duration} ms</Text>
          <View style={s.chart} onLayout={e => setChartWidth(e.nativeEvent.layout.width)}
            onStartShouldSetResponder={() => true}
            onResponderGrant={e => scrub(e.nativeEvent.locationX)}
            onResponderMove={e => scrub(e.nativeEvent.locationX)}>
            <View pointerEvents="none" style={StyleSheet.absoluteFill}>
              <View style={s.centerLine}/>
              <View style={{position:'absolute',height:240,width:2,left:11 + ply*step,backgroundColor:'#30382e'}}/>
              {positions.map((p,i) => {
                const y = 12 + (100 - p.white) * 2.16;
                const color = p.white >= 50 ? '#54773c' : '#ac5035';
                return <View key={i} style={{position:'absolute',left:12 + i*step,top:0}}>
                  <View style={{position:'absolute',left:-1,top:Math.min(y,120),height:Math.abs(y-120),width:2,backgroundColor:color}}/>
                  <View style={{position:'absolute',top:y-4,left:-4,width:8,height:8,borderRadius:4,backgroundColor:color}}/>
                </View>;
              })}
              <View style={{position:'absolute',left:4+ply*step,top:4+(100-point.white)*2.16,width:16,height:16,borderRadius:8,borderWidth:3,borderColor:'#263229',backgroundColor:'white'}}/>
            </View>
          </View>
          <Text style={s.help}>Black ↓  ·  Tap or drag across the graph to replay.</Text>
        </>}
        <TextInput multiline editable={!running} style={[s.input,{minHeight:70}]} value={notes[ply]}
          placeholder={'Comment on ' + moveLabel(ply)} onFocus={()=>play(false)}
          onChangeText={v=>{setNotes(old=>old.map((note,i)=>i===ply?v:note));setDirty(true);}} />
        {positions && <>
          <Pressable disabled={running} style={s.primary} onPress={()=>void persist(positions,duration)}>
            <Text style={s.primaryText}>{saved && !dirty ? 'Saved in Saved analysis' : 'Save changes'}</Text>
          </Pressable>
          <Pressable style={s.control} onPress={()=>void onExport(annotatedPgn())}><Text style={s.link}>Export annotated PGN</Text></Pressable>
            <View style={s.accuracyRow}>
              <View style={s.accuracyCard}><Text style={s.help}>White accuracy</Text><Text style={s.accuracyValue}>{accuracy('w')?.toFixed(1) ?? '—'}{accuracy('w') === null ? '' : '%'}</Text></View>
              <View style={s.accuracyCard}><Text style={s.help}>Black accuracy</Text><Text style={s.accuracyValue}>{accuracy('b')?.toFixed(1) ?? '—'}{accuracy('b') === null ? '' : '%'}</Text></View>
            </View>
            <Text style={s.sectionTitle}>Move review</Text>

          {history.map((move,i)=><Pressable key={i} style={[s.moveRow,ply===i+1 && s.timeSelected]} onPress={()=>{jump(i+1);scroll.current?.scrollTo({y:0});}}>
            <Text style={s.moveName}>{moveLabel(i+1)}{notes[i+1] ? ' ✎' : ''}</Text>
            <Text style={s.moveClass}>{reviews[i].label}</Text>
            <Text style={s.moveEval}>{scoreText(positions[i+1])}</Text>
          </Pressable>)}
          <View style={s.timeRow}>
            {[150, 300, 600].map((time) => <Pressable key={time} disabled={running} onPress={() => setMoveTime(time)} style={[s.timeButton, moveTime === time && s.timeSelected]}><Text style={[s.timeText, moveTime === time && s.timeTextSelected]}>{time} ms</Text></Pressable>)}
          </View>
          <Pressable style={s.primary} disabled={running || !pgn.trim()} onPress={() => void analyze()}><Text style={s.primaryText}>{running ? `Analyzing ${progress} / ${history.length + 1} positions…` : positions ? 'Analyze again' : 'Analyze & save'}</Text></Pressable>
          {running && <Pressable style={s.cancel} onPress={cancel}><Text style={s.cancelText}>Cancel analysis</Text></Pressable>}
          {!!error && <Text style={s.error}>{error}</Text>}

          <Text style={s.footer}>Stockfish 19 · GPL-3.0 · Analysis runs on this device.</Text>
        </>}
      </ScrollView>
    </View>
  </Modal>;
}

const s = StyleSheet.create({
  input: { backgroundColor: 'white', padding: 12, borderRadius: 10, color: '#30382e' },
  selected: { textAlign: 'center', fontWeight: '700', color: '#30382e' },
  control: { flexGrow: 1, minHeight: 42, justifyContent:'center', alignItems:'center', backgroundColor:'white', borderRadius:10 },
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
  accuracyRow: { flexDirection: 'row', gap: 10 },
  accuracyCard: { flex: 1, backgroundColor: '#fff', padding: 13, borderRadius: 11 },
  accuracyValue: { fontSize: 22, fontWeight: '900', color: '#42563a', marginTop: 4 },
  moveRow: { backgroundColor: '#fff', borderRadius: 9, paddingHorizontal: 12, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', gap: 8 },
  moveName: { width: 105, fontSize: 14, fontWeight: '800', color: '#343a31' },
  moveClass: { flex: 1, fontSize: 12, color: '#5b6e4d', fontWeight: '600' },
  moveEval: { color: '#58694c', fontVariant: ['tabular-nums'], fontSize: 12 },
  footer: { color: '#93988e', fontSize: 10, lineHeight: 15, marginTop: 6 },
});
