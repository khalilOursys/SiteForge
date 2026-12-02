# Vérifications navigateur (Playwright)

Depuis l’étape 18 (décision `ui-check-tool`). Parcourt le créateur et deux sites d’exemple publiés à
375 px et 1280 px, capture chaque écran et mesure la mise en page mobile (`layout.spec.ts`,
résultats dans `docs/qa/mobile-375.md`).

```bash
npm run e2e:install   # une fois : télécharge Chromium pour Playwright
npm run e2e           # lance sa propre API (:3201) et son Vite (:3200), puis les tests
npx tsx e2e/summarize.ts [mobile-375|desktop-1280]   # tableau Markdown du dernier passage
npm run e2e:report    # rapport HTML (traces des échecs)
```

- Il faut la base PostgreSQL locale (`DATABASE_URL` de `backend/.env`). Les comptes créés
  (`e2e-…@siteforge.test`) sont supprimés à la fin (`global-teardown.ts`), avec leurs sites.
- L’API de test force le générateur stub (`SITE_GENERATOR=stub`) : aucun appel Gemini. Le domaine
  est vérifié avec la simulation de développement « libre » (pas d’appel RDAP).
- Les fichiers envoyés vont dans `e2e/.data/`, les captures et rapports dans `e2e/.output/`
  (non versionnés, vidés à chaque passage).
- Peut tourner pendant `npm run dev` (ports différents ; Vite est lancé avec `--bypass-lock`).
