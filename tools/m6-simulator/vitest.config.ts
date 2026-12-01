import { defineConfig } from 'vitest/config';

// La signature et le chiffrement S/MIME (AS2) sont lents sur les exécuteurs CI partagés :
// un scénario enchaîne plusieurs échanges complets et dépasse le délai par défaut de 5 s.
export default defineConfig({
  test: {
    testTimeout: 30_000,
  },
});
