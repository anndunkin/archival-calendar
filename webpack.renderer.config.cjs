const path = require('path');
const fs = require('fs');
const { sources, Compilation } = require('webpack');

/** Writes index.html next to the bundle and adds the script tag to it. */
const emitIndexHtml = {
  apply(compiler) {
    const template = path.resolve(__dirname, 'src/renderer/index.html');
    compiler.hooks.thisCompilation.tap('emit-index-html', (compilation) => {
      compilation.hooks.processAssets.tap(
        { name: 'emit-index-html', stage: Compilation.PROCESS_ASSETS_STAGE_ADDITIONAL },
        () => {
          compilation.fileDependencies.add(template);
          const html = fs
            .readFileSync(template, 'utf8')
            .replace('</head>', '  <script defer src="renderer.js"></script>\n  </head>');
          compilation.emitAsset('index.html', new sources.RawSource(html));
        }
      );
    });
  }
};

module.exports = {
  target: 'web',
  entry: './src/renderer/index.tsx',
  output: {
    path: path.resolve(__dirname, 'dist/renderer'),
    filename: 'renderer.js',
    publicPath: ''
  },
  module: {
    rules: [
      {
        test: /\.tsx?$/,
        use: 'ts-loader',
        exclude: /node_modules/
      },
      {
        test: /\.css$/,
        use: ['style-loader', 'css-loader']
      }
    ]
  },
  resolve: {
    extensions: ['.tsx', '.ts', '.js', '.json']
  },
  plugins: [emitIndexHtml],
  devServer: {
    port: 9000,
    static: path.resolve(__dirname, 'dist/renderer'),
    hot: true
  }
};
