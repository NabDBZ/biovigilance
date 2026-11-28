// Fixture volontairement fautive : chaque texte ci-dessous doit être signalé par la règle
// « aucun texte en dur » (tests/unit/no-hardcoded-text.test.ts). Ne pas corriger.
export function HardcodedText() {
  return (
    <section>
      <h1>Accueil</h1>
      <p>{'Aucune tâche pour aujourd’hui'}</p>
      <button type="button" aria-label="Fermer la fenêtre">
        {`Fermer`}
      </button>
      <img src="/logo.png" alt="Logo de Biomed" />
    </section>
  );
}
