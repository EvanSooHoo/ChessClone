const { getDefaultConfig } = require('expo/metro-config');
const config = getDefaultConfig(__dirname);
for (const extension of ['onnx', 'wasm', 'html']) {
  if (!config.resolver.assetExts.includes(extension)) config.resolver.assetExts.push(extension);
}
if (!config.resolver.assetExts.includes('txt')) config.resolver.assetExts.push('txt');
module.exports = config;