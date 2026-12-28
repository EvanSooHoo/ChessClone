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

async function prepareMaiaRuntime() {
  const root = FileSystem.documentDirectory;
  if (!root) throw new Error('No writable app directory is available for Maia.');
  const directory = root + 'maia-web/';
  await FileSystem.makeDirectoryAsync(directory, { intermediates: true });

  for (const file of BUNDLED_FILES) {
    const asset = Asset.fromModule(file.moduleId);
    await asset.downloadAsync();
    if (!asset.localUri) throw new Error('Could not locate bundled Maia asset: ' + file.name);

    const sourceInfo = await FileSystem.getInfoAsync(asset.localUri);
    const destination = directory + file.name;
    const destinationInfo = await FileSystem.getInfoAsync(destination);
    if (!sourceInfo.exists || typeof sourceInfo.size !== 'number' || sourceInfo.size === 0) {
      throw new Error('Bundled Maia asset is missing or empty: ' + file.name);
    }
    if (!destinationInfo.exists || destinationInfo.size !== sourceInfo.size) {
      await FileSystem.copyAsync({ from: asset.localUri, to: destination });
    }

    const copiedInfo = await FileSystem.getInfoAsync(destination);
    if (!copiedInfo.exists || copiedInfo.size !== sourceInfo.size) {
      throw new Error('Could not copy the complete Maia asset into app storage: ' + file.name);
    }
  }

  return { uri: directory + 'runner.html', directory };
}

export function MaiaWebView() {
  const [runtime, setRuntime] = useState<{ uri: string; directory: string } | null>(null);
  const setRef = useCallback((view: any) => {
    attachMaiaWebView(view ? { injectJavaScript: (script) => view.injectJavaScript(script) } : null);
  }, []);

  useEffect(() => {
    let active = true;
    prepareMaiaRuntime()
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