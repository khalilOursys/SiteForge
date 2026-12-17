# Section models (step 51)

Put each section model here exactly as it was made, one folder per model, named `<type>.<name>`:

```
docs/section-models/
  hero.arch-showcase/
  hero.bento-mosaic/
  …
  features.alternating-rows/
  features.cards-grid/
  …
```

Keep everything a model's folder holds (HTML, CSS, JS or JSX, images, a screenshot). Nothing here is served or imported by the app: step 51 (T102) rewrites each model as a layout (`variant`) of its section in the standard template `shared/templates/classic/`, which the client then picks in Step 6's « Design » tab.

Like `docs/reference-sites/`, this folder is excluded from ESLint and Prettier.
