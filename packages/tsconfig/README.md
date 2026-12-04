<!-- Shared TypeScript settings. -->
# @internetadventurer/tsconfig

The TypeScript settings the site's packages (`apps/site`, `apps/site/web`) extend: strict, `verbatimModuleSyntax`, no emit. Each package adds its own target and module settings. TypeScript comes from the workspace catalog, so every package checks with the same compiler: TypeScript 7.1, the native compiler.

The SDK (`sdks/typescript`) is published for Node 20+ and keeps its own settings; the phone app keeps Expo's.
