const presets = [
	[
		"@babel/preset-env", {
			"debug": !!process.env.DEBUG || false,
		}
	]
];
const plugins = [
	["@babel/plugin-transform-runtime", {
		"absoluteRuntime": false,
	}]
];

module.exports = { presets, plugins };