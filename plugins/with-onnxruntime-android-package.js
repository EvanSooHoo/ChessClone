const { withMainApplication } = require('@expo/config-plugins');

module.exports = function withOnnxRuntimeAndroidPackage(config) {
  return withMainApplication(config, config => {
    const className = 'ai.onnxruntime.reactnative.OnnxruntimePackage';
    const packageImport = `import ${className}`;
    let source = config.modResults.contents;

    if (config.modResults.language === 'kt') {
      if (!source.includes(packageImport)) {
        source = source.replace(/^(package [^\n]+\n)/, `$1\n${packageImport}\n`);
      }
      if (!source.includes('add(OnnxruntimePackage())')) {
        const marker = 'PackageList(this).packages.apply {';
        if (!source.includes(marker)) throw new Error('Could not locate Expo Android PackageList insertion point.');
        source = source.replace(marker, `${marker}\n          add(OnnxruntimePackage())`);
      }
    } else {
      throw new Error(`Unsupported Android MainApplication language: ${config.modResults.language}`);
    }

    config.modResults.contents = source;
    return config;
  });
};
