const baseConfig = require('@amhuman/config-eslint/react');

const filteredExtends = (baseConfig.extends || []).filter(
    (entry) => entry !== 'plugin:react-hooks/recommended' && entry !== 'plugin:react/recommended',
);
const filteredPlugins = (baseConfig.plugins || []).filter(
    (plugin) => plugin !== 'react-hooks' && plugin !== 'react',
);

/** @type {import('eslint').Linter.Config} */
module.exports = {
    ...baseConfig,
    extends: [...filteredExtends, 'next/core-web-vitals'],
    plugins: filteredPlugins,
};
