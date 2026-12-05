const path = require('node:path');
const { getDefaultConfig } = require('expo/metro-config');
const { withNativeWind } = require('nativewind/metro');

const config = getDefaultConfig(__dirname);

const DISABLED_OPTIONAL_STUB = path.resolve(__dirname, 'scripts/metro-disabled-optional.cjs');

function isDisabledOptionalModule(moduleName) {
  return (
    moduleName === 'expo-symbols' ||
    moduleName.startsWith('expo-symbols/') ||
    moduleName.startsWith('@expo-google-fonts/material-symbols') ||
    moduleName === '@expo/ui' ||
    moduleName.startsWith('@expo/ui/')
  );
}

const prevResolveRequest = config.resolver?.resolveRequest;
config.resolver = {
  ...config.resolver,
  resolveRequest: (context, moduleName, platform) => {
    if (isDisabledOptionalModule(moduleName)) {
      return {
        filePath: DISABLED_OPTIONAL_STUB,
        type: 'sourceFile',
      };
    }
    if (prevResolveRequest) {
      return prevResolveRequest(context, moduleName, platform);
    }
    return context.resolveRequest(context, moduleName, platform);
  },
};

const prevGetTransformOptions = config.transformer?.getTransformOptions;
config.transformer = {
  ...config.transformer,
  getTransformOptions: async (entryPoints, options, getDependenciesOf) => {
    const base = prevGetTransformOptions
      ? await prevGetTransformOptions(entryPoints, options, getDependenciesOf)
      : {};
    return {
      ...base,
      transform: {
        ...base?.transform,
        experimentalImportSupport: false,
        inlineRequires: true,
      },
    };
  },
};

module.exports = withNativeWind(config, { input: './src/global.css' });
