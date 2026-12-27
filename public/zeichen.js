'use strict';
/*
 * ZENTRALE STELLE für Deuten und Emotes. Server und Browser lesen dieselbe Datei.
 *
 * KRITISCHE_ZEICHEN: Welche Geste steht für welche Kritische? Die Karten dazu stehen in regeln.js.
 *   geste: 'kuss'        Kussmund
 *          'augeRechts'  rechtes Auge der Figur zwinkert (auf dem Bildschirm links)
 *          'augeLinks'   linkes Auge der Figur zwinkert (auf dem Bildschirm rechts)
 *          'hoch'        beide Augen nach oben, die Figur legt sich zurück
 * WEITERE_ZEICHEN: Zeichen, die nicht für eine bestimmte Karte stehen.
 */
(function (root) {
  const ZEICHEN = {
    KRITISCHE_ZEICHEN: {
      max: { name: 'Max', geste: 'kuss' },
      bell: { name: 'Bell', geste: 'augeRechts' },
      spitz: { name: 'Spitz', geste: 'augeLinks' },
    },
    WEITERE_ZEICHEN: {
      nix: { name: 'Nix', geste: 'hoch' }, // Ich habe gar nichts
    },
    // Bieten die Gegner, kann man den Partner fragen, wie gut er aufgestellt ist.
    FRAGE: {
      antworten: ['Gut', 'Geht so', 'Schlecht'],
      alleSehenEs: false, // true: Frage und Antwort sieht der ganze Tisch
    },
    // Absprache zum laufenden Stich, zu viert. Alle am Tisch sehen sie, bluffen ist erlaubt.
    STICH: {
      saetze: ['Ich mach ihn!', 'Mach du!', 'Kannst du?'],
      antworten: ['Ja!', 'Nein!'],
      dauer: 3500,        // so lange steht die Sprechblase
      pause: 2000,        // Pause bis zum nächsten Satz
    },
    DAUER: 1000,          // ein einzelnes Zeichen (ein Zucken, ein Zwinkern)
    PAUSE: 2500,          // Pause danach
    TIPP_WARTEN: 500,     // so lange nach dem letzten Tippen wird gesendet
    MAX_LINKS: 3,
    GEGNER_MERKEN: 0.25,  // Bots bemerken Zeichen der Gegner nur so oft

    /*
     * AVATARE: alle.webp zeigt die 18 Profilbilder (6 x 3, in dieser Reihenfolge). <id>.webp ist der Bogen fürs Spiel
     * mit 4 x 3 gleich großen Feldern: Tischbild, Schulter rechts, Schulter links, Rahmen / Lid rechts, Lid links, Mund, Kuss / Blick nach oben.
     * kuss: Mitte des Mundes in Prozent.
     */
    AVATARE: [
      { id: 'bursch', name: 'Bursch', kuss: [57.5, 47] }, { id: 'dirndl', name: 'Dirndl', kuss: [61, 53.5] },
      { id: 'grantler', name: 'Grantler', kuss: [48, 56] }, { id: 'bierbruder', name: 'Bierbruder', kuss: [57, 50] },
      { id: 'wirtin', name: 'Wirtin', kuss: [62.5, 55] }, { id: 'lausbub', name: 'Lausbub', kuss: [55.5, 48.5] },
      { id: 'kuh', name: 'Kuh', kuss: [54, 63.5] }, { id: 'ork', name: 'Ork', kuss: [58, 53.5] },
      { id: 'schneemann', name: 'Schneemann', kuss: [55, 58] }, { id: 'roboter', name: 'Roboter', kuss: [52.5, 50.5] },
      { id: 'hund', name: 'Hund', kuss: [55.5, 55.5] }, { id: 'knochenkini', name: 'Knochenkini', kuss: [52.5, 59] },
      { id: 'astronaut', name: 'Astronaut', kuss: [54, 46.5] }, { id: 'wikinger', name: 'Wikinger', kuss: [56, 50] },
      { id: 'drache', name: 'Drache', kuss: [64.5, 54] }, { id: 'panda', name: 'Panda', kuss: [54.5, 49.5] },
      { id: 'katz', name: 'Katz', kuss: [54, 53.5] }, { id: 'sensenmann', name: 'Sensenmann', kuss: [52, 52.5] },
    ],

    EMOTES: [
      { text: 'Geh weida!' }, { text: 'Schleich di!' }, { text: 'Hund bist scho!' }, { text: 'Prost!' }, { text: 'Sauber!' },
      { bild: 'krug', name: 'Bierkrug' }, { bild: 'faust', name: 'Faust auf den Tisch' }, { bild: 'unter', name: 'Lachender Unter' },
    ],
    EMOTE_DAUER: 2500,
    EMOTE_PAUSE: 1500,   // so lange nach einem Emote kommt das nächste, es ersetzt dann die alte Blase
  };
  if (typeof module !== 'undefined') module.exports = ZEICHEN; else root.ZEICHEN = ZEICHEN;
})(this);
