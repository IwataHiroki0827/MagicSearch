import { defineConfig } from '@vscode/test-cli';

export default defineConfig({
	files: 'out/test/suite/**/*.test.js',
	// 統合テスト用の作業フォルダ(テスト中に tmp-gen/ を作って消す)
	workspaceFolder: './test-fixtures/workspace',
	// 他の拡張を読み込まない(結果を安定させる)
	launchArgs: ['--disable-extensions', '--disable-workspace-trust'],
	mocha: {
		ui: 'tdd',
		timeout: 20000,
	},
});
