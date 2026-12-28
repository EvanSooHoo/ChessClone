import React from 'react';
import { View, Text, StyleSheet, Pressable } from 'react-native';
import type { Chess, Color, Square } from 'chess.js';

const glyph: Record<string,string> = {wk:'♔',wq:'♕',wr:'♖',wb:'♗',wn:'♘',wp:'♙',bk:'♚',bq:'♛',br:'♜',bb:'♝',bn:'♞',bp:'♟'};
const files = 'abcdefgh';
export function Board({ currentChess, orientation, boardSize, selected = null, legal = [], tapSquare }: {
  currentChess: Chess; orientation: Color; boardSize: number;
  selected?: Square | null; legal?: Square[]; tapSquare?: (sq: Square) => void;
}) {
  const cell = boardSize / 8;
  const rankList = orientation === 'w' ? [8,7,6,5,4,3,2,1] : [1,2,3,4,5,6,7,8];
  const fileList = orientation === 'w' ? [...files] : [...files].reverse();
  const last = currentChess.history({verbose:true}).at(-1);
  return (
    <View style={s.boardWrap}>
      <View style={[s.board, { width: boardSize, height: boardSize }]}>
        {rankList.map((rank, row) => (
          <View key={rank} style={s.rank}>
            {fileList.map((file, col) => {
              const sq = (file + rank) as Square;
              const p = currentChess.get(sq);
              const dark = (files.indexOf(file) + rank) % 2 === 1;
              const isLast = last?.from === sq || last?.to === sq;
              const check = p?.type === 'k' && p.color === currentChess.turn() && currentChess.isCheck();
              const backgroundColor = check ? '#e56b67' : isLast ? '#cdd66f'
                : selected === sq ? '#c8d66c' : dark ? '#779657' : '#eeeed2';
              const color = dark ? '#eeeed2' : '#779657';
              const dotSize = cell * (p ? 0.82 : 0.25);

              return (
                <Pressable key={sq} disabled={!tapSquare} onPress={() => tapSquare?.(sq)}
                  style={[s.square, { backgroundColor }]}>
                  {col === 0 && <Text style={[s.coord, { color, top: 1, left: 2 }]}>{rank}</Text>}
                  {row === 7 && <Text style={[s.coord, { color, bottom: 0, right: 3 }]}>{file}</Text>}
                  {p && (
                    <Text style={[s.piece, {
                      fontSize: Math.max(25, cell * 0.77),
                      lineHeight: cell * 0.95,
                      color: p.color === 'w' ? '#fffdf5' : '#263229',
                      textShadowColor: p.color === 'w' ? '#29342a' : '#f3f0de',
                    }]}>{glyph[p.color + p.type]}</Text>
                  )}
                  {legal.includes(sq) && (
                    <View style={[s.dot, { width: dotSize, height: dotSize, borderRadius: cell }]} />
                  )}
                </Pressable>
              );
            })}
          </View>
        ))}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  boardWrap: { padding: 5, borderRadius: 9, backgroundColor: '#fff', elevation: 3, marginTop: 5 },
  board: { overflow: 'hidden', borderRadius: 4 },
  rank: { flex: 1, flexDirection: 'row' },
  square: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  coord: { position: 'absolute', fontSize: 9, fontWeight: '800', zIndex: 2 },
  piece: { textAlign: 'center', textShadowOffset: { width: 1, height: 1 }, textShadowRadius: 2 },
  dot: { position: 'absolute', backgroundColor: 'rgba(31,38,25,0.27)' },
});
