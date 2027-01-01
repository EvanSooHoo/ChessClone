import React, { useCallback, useEffect, useState } from 'react';
import { Asset } from 'expo-asset';
import * as FileSystem from 'expo-file-system/legacy';
import { StyleSheet } from 'react-native';
const WebView: any = require('react-native-webview').default;
import { attachMaiaWebView, handleMaiaWebViewError, handleMaiaWebViewMessage } from './maia';

const BUNDLED_FILES = [
  { name: 'runner.html', moduleId: require('./assets/maia-web/runner.html') },
  { name: 'ort.wasm.min.js', moduleId: require('./assets/maia-web/ort.wasm.min.js.txt') },
  { name: 'ort-wasm-simd-threaded.mjs', moduleId: require('./assets/maia-web/ort-wasm-simd-threaded.mjs.txt') },
  { name: 'ort-wasm-simd-threaded.wasm', moduleId: require('./assets/maia-web/ort-wasm-simd-threaded.wasm') },
  { name: 'model.onnx', moduleId: require('./assets/maia/model.onnx') },
];

type LoadProgress = { percent: number; message: string };
type MaiaWebViewProps = { onProgress: (progress: LoadProgress) => void };

const FILE_WEIGHTS = [4773, 50067, 24274, 12361745, 45683686];
const TOTAL_WEIGHT = FILE_WEIGHTS.reduce((sum, size) => sum + size, 0);

async function prepareMaiaRuntime(onProgress: MaiaWebViewProps['onProgress']) {
  const root = FileSystem.documentDirectory;
  if (!root) throw new Error('No writable app directory is available for Maia.');
  const directory = root + 'maia-web/';
  await FileSystem.makeDirectoryAsync(directory, { intermediates: true });
  let completedWeight = 0;
  onProgress({ percent: 0, message: 'Preparing Maia’s on-device files…' });

  for (let index = 0; index < BUNDLED_FILES.length; index += 1) {
    const file = BUNDLED_FILES[index];
    const asset = Asset.fromModule(file.moduleId);
    const destination = directory + file.name;
    const destinationInfo = await FileSystem.getInfoAsync(destination);
    const weight = FILE_WEIGHTS[index];
    const report = (fraction: number) => onProgress({
      percent: Math.min(94, Math.floor(((completedWeight + weight * fraction) / TOTAL_WEIGHT) * 94)),
      message: file.name === 'model.onnx' ? 'Downloading Maia’s 46 MB model…' : `Loading Maia runtime files (${index + 1}/${BUNDLED_FILES.length})…`,
    });

    if (destinationInfo.exists && destinationInfo.size === weight) {
      completedWeight += weight;
      report(1);
      continue;
    }

    if (asset.uri.startsWith('http://') || asset.uri.startsWith('https://')) {
      const download = FileSystem.createDownloadResumable(
        asset.uri,
        destination,
        {},
        (progress) => report(progress.totalBytesExpectedToWrite > 0
          ? progress.totalBytesWritten / progress.totalBytesExpectedToWrite
          : 0),
      );
      const result = await download.downloadAsync();
      if (!result || result.status < 200 || result.status >= 300) {
        throw new Error(`Could not download Maia asset ${file.name}${result ? ` (HTTP ${result.status})` : ''}.`);
      }
    } else {
      await asset.downloadAsync();
      if (!asset.localUri) throw new Error('Could not locate bundled Maia asset: ' + file.name);
      const sourceInfo = await FileSystem.getInfoAsync(asset.localUri);
      if (!sourceInfo.exists || typeof sourceInfo.size !== 'number' || sourceInfo.size === 0) {
        throw new Error('Bundled Maia asset is missing or empty: ' + file.name);
      }
      await FileSystem.copyAsync({ from: asset.localUri, to: destination });
    }

    const copiedInfo = await FileSystem.getInfoAsync(destination);
    if (!copiedInfo.exists || typeof copiedInfo.size !== 'number' || copiedInfo.size === 0) {
      throw new Error('Could not copy the complete Maia asset into app storage: ' + file.name);
    }
    completedWeight += weight;
    report(1);
  }

  onProgress({ percent: 96, message: 'Loading Maia model and starting the inference engine…' });
  return { uri: directory + 'runner.html', directory };
}

export function MaiaWebView({ onProgress }: MaiaWebViewProps) {
  const [runtime, setRuntime] = useState<{ uri: string; directory: string } | null>(null);
  const setRef = useCallback((view: any) => {
    attachMaiaWebView(view ? { injectJavaScript: (script) => view.injectJavaScript(script) } : null);
  }, []);

  useEffect(() => {
    let active = true;
    prepareMaiaRuntime(onProgress)
      .then((result) => { if (active) setRuntime(result); })
      .catch((error) => {
        if (active) handleMaiaWebViewError(error instanceof Error ? error.message : String(error));
      });
    return () => {
      active = false;
      attachMaiaWebView(null);
    };
  }, []);

  if (!runtime) return null;
  return (
    <WebView
      ref={setRef}
      source={{ uri: runtime.uri }}
      style={styles.runtime}
      originWhitelist={['*']}
      javaScriptEnabled
      allowFileAccess
      allowFileAccessFromFileURLs
      allowingReadAccessToURL={runtime.directory}
      onMessage={(event: { nativeEvent: { data: string } }) => handleMaiaWebViewMessage(event.nativeEvent.data)}
      onError={(event: { nativeEvent: { description: string } }) => handleMaiaWebViewError(event.nativeEvent.description)}
      onShouldStartLoadWithRequest={(request: { url: string }) => request.url.startsWith('file://') || request.url === 'about:blank'}
    />
  );
}

const styles = StyleSheet.create({
  runtime: { position: 'absolute', left: 0, top: 0, width: 2, height: 2, opacity: 0.01 },
});