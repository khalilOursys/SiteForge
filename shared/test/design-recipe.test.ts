// Unit tests of the custom designs' layout recipes (step 44 part A, T088, decision
// `design-recipe`): the combinations, their codes and distances, and the pick that keeps the
// designs of one sector and pack apart. `npm test -w shared`.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  DESIGN_RECIPE_AXES,
  DESIGN_RECIPE_COUNT,
  type DesignRecipe,
  designRecipeCode,
  designRecipeDistance,
  designRecipeFromCode,
  designRecipeLines,
  designRecipeSchema,
  designRecipeSummary,
  pickDesignRecipe,
} from '../src/design-recipe.js';

describe('design recipes', () => {
  it('has the 6 axes the user chose: 5,760 combinations', () => {
    assert.deepEqual(
      DESIGN_RECIPE_AXES.map((axis) => [axis.key, axis.options.length]),
      [
        ['header', 4],
        ['hero', 6],
        ['card', 5],
        ['rhythm', 4],
        ['shapes', 4],
        ['mood', 3],
      ],
    );
    assert.equal(DESIGN_RECIPE_COUNT, 5760);
    for (const axis of DESIGN_RECIPE_AXES) {
      const ids = axis.options.map((option) => option.id);
      assert.equal(new Set(ids).size, ids.length, axis.key);
    }
  });

  it('numbers every combination once, and back', () => {
    const seen = new Set<string>();
    for (let code = 0; code < DESIGN_RECIPE_COUNT; code++) {
      const recipe = designRecipeFromCode(code);
      assert.equal(designRecipeCode(recipe), code);
      assert.ok(designRecipeSchema.safeParse(recipe).success);
      seen.add(JSON.stringify(recipe));
    }
    assert.equal(seen.size, DESIGN_RECIPE_COUNT);
    assert.throws(() => designRecipeFromCode(DESIGN_RECIPE_COUNT));
    assert.throws(() => designRecipeCode({ ...designRecipeFromCode(0), hero: 'nope' }));
  });

  it('refuses a saved recipe of another shape', () => {
    assert.equal(designRecipeSchema.safeParse({ header: 'side' }).success, false);
    assert.equal(
      designRecipeSchema.safeParse({ ...designRecipeFromCode(0), mood: 'neon' }).success,
      false,
    );
  });

  it('counts the axes that differ', () => {
    const a = designRecipeFromCode(0);
    assert.equal(designRecipeDistance(a, a), 0);
    assert.equal(designRecipeDistance(a, { ...a, hero: 'slider', mood: 'dark' }), 2);
    assert.equal(designRecipeDistance(a, designRecipeFromCode(DESIGN_RECIPE_COUNT - 1)), 6);
  });

  it('gives the second design of a sector a recipe that differs on every axis', () => {
    const first = pickDesignRecipe([], [], 'site-a');
    const second = pickDesignRecipe([first], [], 'site-b');
    assert.equal(designRecipeDistance(first, second), 6);
  });

  it('is deterministic for one seed, and the seed spreads the first pick', () => {
    assert.deepEqual(pickDesignRecipe([], [], 'x'), pickDesignRecipe([], [], 'x'));
    const firsts = new Set(
      Array.from({ length: 20 }, (_, n) => designRecipeCode(pickDesignRecipe([], [], `s${n}`))),
    );
    assert.ok(firsts.size > 10, `${firsts.size} distinct first picks`);
  });

  it('never gives a site a recipe it already has while another remains', () => {
    const mine = designRecipeFromCode(42);
    // Every combination but two is used by the sector; the site has one of the two left.
    const left = [42, 4000];
    const used: DesignRecipe[] = [];
    for (let code = 0; code < DESIGN_RECIPE_COUNT; code++) {
      if (!left.includes(code)) used.push(designRecipeFromCode(code));
    }
    assert.equal(designRecipeCode(pickDesignRecipe(used, [mine], 'z')), 4000);
    // All used: still a recipe, not the site's.
    const all = [...used, mine, designRecipeFromCode(4000)];
    assert.notEqual(designRecipeCode(pickDesignRecipe(all, [mine], 'z')), 42);
  });

  it('keeps 1,000 designs of one sector apart: no two alike, well spread', () => {
    const used: DesignRecipe[] = [];
    const nearest: number[] = [];
    const started = Date.now();
    for (let n = 0; n < 1000; n++) {
      const recipe = pickDesignRecipe(used, [], `site-${n}`);
      if (used.length) {
        nearest.push(Math.min(...used.map((other) => designRecipeDistance(recipe, other))));
      }
      used.push(recipe);
    }
    assert.equal(new Set(used.map(designRecipeCode)).size, 1000);
    // The 100 first designs differ from every earlier one on 3 axes or more, the 700 first on 2
    // or more (a 2-apart set of 5,760 combinations holds about 960 at most).
    assert.ok(Math.min(...nearest.slice(0, 99)) >= 3, 'first 100 at distance 3');
    assert.ok(Math.min(...nearest.slice(0, 699)) >= 2, 'first 700 at distance 2');
    assert.ok(Math.min(...nearest) >= 1, 'never the same');
    // Each value of every axis is used about evenly.
    DESIGN_RECIPE_AXES.forEach((axis) => {
      for (const option of axis.options) {
        const share = used.filter((recipe) => recipe[axis.key] === option.id).length / 1000;
        assert.ok(Math.abs(share - 1 / axis.options.length) < 0.05, `${axis.key}.${option.id}`);
      }
    });
    assert.ok(Date.now() - started < 20_000, 'fast enough');
  });

  it('writes one French line per axis, and a summary', () => {
    const recipe = designRecipeFromCode(1234);
    const lines = designRecipeLines(recipe);
    assert.equal(lines.length, 6);
    assert.match(lines[0], /^- En-tête \(/);
    assert.match(designRecipeSummary(recipe), /^En-tête : .+ · Héros : .+ · Ambiance : .+$/);
  });
});
