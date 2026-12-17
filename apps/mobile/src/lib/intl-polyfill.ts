/**
 * The phone's JavaScript engine (Hermes) has no Intl.PluralRules, so every text with
 * "{count, plural, ...}" failed: Job Market's "Posted within" showed `Market.ageDays` instead of
 * "7 days". This adds it, with English and German rules, before any screen draws. It does
 * nothing where the engine already has it (the web, the tests).
 */
import '@formatjs/intl-pluralrules/polyfill.js';
import '@formatjs/intl-pluralrules/locale-data/en.js';
import '@formatjs/intl-pluralrules/locale-data/de.js';
