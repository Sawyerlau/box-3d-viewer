module.exports = {
  webpack: {
    configure: (webpackConfig) => {
      webpackConfig.ignoreWarnings = [
        {
          module: /node_modules\/@mediapipe\/tasks-vision/,
          message: /Failed to parse source map/,
        },
        function (warning) {
          return (
            warning.message &&
            warning.message.includes('source map') &&
            warning.message.includes('@mediapipe/tasks-vision')
          );
        },
      ];
      return webpackConfig;
    },
  },
};
