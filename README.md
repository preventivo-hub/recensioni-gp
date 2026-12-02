# Recensioni Google di Giardino Perfetto: controllo automatico

Ogni ora GitHub lancia `controlla.mjs`, che legge il profilo Google (senza login): voto medio, totale,
quante recensioni per stelle e quelle che Google mette in evidenza.

- Se arriva una recensione nuova, ne sparisce una, cambia il voto o il controllo smette di funzionare,
  apre una **segnalazione (Issue)** in questo repository: GitHub la manda per email. Le negative hanno
  l'etichetta rossa `negativa`.
- `recensioni.json` è il file pubblico che legge il sito giardino-perfetto.it: voto, totale e le
  quattro recensioni in vetrina (le 5 stelle più recenti con testo).
- `dati/` tiene lo stato, l'archivio delle recensioni, le novità e lo storico giorno per giorno.
- `dati/vetrina.json` (facoltativo): lista di id per fissare a mano le recensioni del sito.

Lettura del file per il sito:
`https://raw.githubusercontent.com/preventivo-hub/recensioni-gp/main/recensioni.json`

Per lanciarlo subito: Actions → «Controlla recensioni Google» → Run workflow.
