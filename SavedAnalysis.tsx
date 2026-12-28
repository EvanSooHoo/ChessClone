import React, { useEffect, useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Chess } from 'chess.js';

export type Position = { cp: number; mate: number | null; white: number; bestMove: string; depth: number };
export type Study = {
  id: string;
  title: string;
  pgn: string;
  positions?: Position[];
  moveTime: number;
  updatedAt: number;
};

const prefix = 'chess-corner-analysis-v1:';

export function newStudy(pgn: string): Study {
  const game = new Chess();
  game.loadPgn(pgn);
  const now = Date.now();
  return {
    id: prefix + now + '-' + Math.random().toString(36).slice(2),
    title: game.getHeaders().Title || 'Game · ' + new Date(now).toLocaleString(),
    pgn, updatedAt: now, moveTime: 300,
  };
}

export function saveStudy(study: Study) {
  return AsyncStorage.setItem(study.id, JSON.stringify(study));
}

export function SavedAnalysis({ onOpen, onClose }: { onOpen: (study: Study) => void; onClose: () => void }) {
  const [entries, setEntries] = useState<Study[]>();
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    async function load() {
      const keys = (await AsyncStorage.getAllKeys()).filter(key => key.startsWith(prefix));
      const items: Study[] = [];
      for (const key of keys) {
        if (!active) return;
        const raw = await AsyncStorage.getItem(key);
        if (raw) items.push(JSON.parse(raw));
      }
      if (active) setEntries(items.sort((a, b) => b.updatedAt - a.updatedAt));
    }
    load().catch(() => setError('Could not read saved analysis.'));
    return () => { active = false; };
  }, []);
  function remove(item: Study) {
    Alert.alert('Delete analysis?', item.title, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: async () => {
        try {
          await AsyncStorage.removeItem(item.id);
          setEntries(old => old?.filter(entry => entry.id !== item.id));
        } catch { setError('Could not delete analysis.'); }
      } },
    ]);
  }
  return <Modal visible animationType="slide" onRequestClose={onClose}>
    <SafeAreaView style={{ flex: 1, backgroundColor: '#f6f5ef' }}>
      <View style={s.row}>
        <Text style={[s.title, { fontSize: 22 }]}>Saved analysis</Text>
        <Pressable onPress={onClose} hitSlop={10}><Text>Done</Text></Pressable>
      </View>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }}>
        {error ? <Text>{error}</Text> : !entries ? <Text>Loading…</Text> : !entries.length ?
          <Text>Analyze a game or paste a PGN. Completed reviews appear here automatically.</Text> : null}
        {entries?.map(item => <View key={item.id} style={s.row}>
          <Pressable style={{ flex: 1, gap: 6 }} onPress={() => onOpen(item)}>
            <Text style={s.title}>{item.title}</Text>
            <Text>{(item.positions?.length ?? 1) - 1} plies · {item.moveTime} ms · {new Date(item.updatedAt).toLocaleDateString()}</Text>
            <Text style={{ color: '#587747' }}>Replay & edit</Text>
          </Pressable>
          <Pressable hitSlop={10} onPress={() => remove(item)}><Text style={{ color: '#a33' }}>Delete</Text></Pressable>
        </View>)}
      </ScrollView>
    </SafeAreaView>
  </Modal>;
}
const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, backgroundColor: 'white', borderRadius: 12 },
  title: { flex: 1, fontWeight: '800', fontSize: 16, color: '#30382e' },
});
