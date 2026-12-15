// Konfiguration aus der Firebase-Konsole (Projekteinstellungen → Meine Apps → Web-App).
// Das ist kein Geheimnis: Diese Werte stehen in jeder Firebase-Webseite. Geschützt wird die
// Datenbank durch die Sicherheitsregeln (database.rules.json) und die anonyme Anmeldung.
// Mit ?test in der Adresse läuft der Online-Modus stattdessen lokal zwischen Browser-Tabs.
export const firebaseConfig = {
  apiKey: "AIzaSyAN_EXEuDuHmkSx9rG8V8KyEZkxFfgyw44",
  authDomain: "kritzel-imposter.firebaseapp.com",
  databaseURL: "https://kritzel-imposter-default-rtdb.europe-west1.firebasedatabase.app",
  projectId: "kritzel-imposter",
  storageBucket: "kritzel-imposter.firebasestorage.app",
  messagingSenderId: "530607968159",
  appId: "1:530607968159:web:10655530cdd9618f5ab7aa",
};
