import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import assert from 'node:assert/strict';

const dir = process.argv[2] ?? 'data/raw/twiggy_genie_v1';
const read = async name => JSON.parse(await readFile(join(dir, name + '.json'), 'utf8'));
const [restaurants, dishes, intents] = await Promise.all(['restaurants', 'dishes', 'intents'].map(read));
for (const [rows, count] of [[restaurants, 120], [dishes, 3000], [intents, 40]]) {
  assert.equal(rows.length, count);
  assert.equal(new Set(rows.map(row => row.id)).size, count);
}
const counts = new Map(restaurants.map(r => [r.id, 0]));
for (const dish of dishes) {
  assert.ok(counts.has(dish.restaurant_id), dish.id);
  counts.set(dish.restaurant_id, counts.get(dish.restaurant_id) + 1);
  assert.ok(['veg', 'egg', 'nonveg'].includes(dish.veg_type));
  assert.ok(Array.isArray(dish.allergens));
  assert.ok(dish.price > 0 && dish.prep_minutes > 0);
}
for (const [id, n] of counts) assert.equal(n, 25, id);
console.log({
  restaurants: restaurants.length, closed: restaurants.filter(r => !r.is_open).length,
  cities: [...new Set(restaurants.map(r => r.city))], dishes: dishes.length,
  allergens: [...new Set(dishes.flatMap(d => d.allergens))].sort(),
  intents: intents.length, uniqueRequests: new Set(intents.map(i => i.text)).size
});
