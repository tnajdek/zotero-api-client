import js from "@eslint/js";
import globals from "globals";

export default [
	// Only lint library sources, tests and root config files
	{
		ignores: ["*", "!src/", "!test/", "!*.config.{js,mjs,cjs}", "!.babelrc.cjs"],
	},

	// ESLint core recommended rules
	js.configs.recommended,

	// Library sources
	{
		files: ["src/**/*.js"],
		languageOptions: {
			ecmaVersion: "latest",
			sourceType: "module",
			globals: {
				...globals.browser,
				...globals.node,
			},
		},
	},
	// Tests and fixtures
	{
		files: ["test/**/*.js"],
		languageOptions: {
			ecmaVersion: "latest",
			sourceType: "module",
			globals: {
				...globals.node,
			},
		},
	},
	// Build tools and config files
	{
		files: ["*.config.{js,mjs,cjs}", ".babelrc.cjs"],
		languageOptions: {
			globals: {
				...globals.node,
			},
		},
	},
];
