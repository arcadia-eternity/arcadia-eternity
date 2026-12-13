import compiler from '@typescript/native/package.json' with { type: 'json' }

await import(new URL(compiler.bin.tsc, import.meta.resolve('@typescript/native/package.json')))
