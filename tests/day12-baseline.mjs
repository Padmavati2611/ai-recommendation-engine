const BASE = (process.env.BASE_URL ?? 'http://localhost:3000').replace(/\/+$/, '');
const TEST_USER = 'day12_baseline_user';

let passed = 0;
let failed = 0;

async function json(path, init) {
  const response = await fetch(BASE + path, init);
  const text = await response.text();
  let body = null;
  try {
    body = text ? JSON.parse(text) : text;
  } catch {
    body = text;
  }
  return { response, body, text };
}

function check(id, moduleName, condition, detail) {
  if (condition) passed += 1;
  else failed += 1;
  console.log(`${id} | ${moduleName} | ${condition ? 'PASS' : 'FAIL'} | ${detail}`);
}

async function main() {
  let r = await json('/');
  check('BASE-01', 'Homepage', r.response.status === 200 && r.text.includes('id="root"'), `HTTP ${r.response.status}, root marker ${r.text.includes('id="root"')}`);

  r = await json('/api/health');
  check('BASE-02', 'Health', r.response.status === 200 && r.body.status === 'ok', `HTTP ${r.response.status}, db=${JSON.stringify(r.body.database)}`);

  r = await json('/api/users');
  check('BASE-03', 'Users', r.response.status === 200 && Array.isArray(r.body.users), `HTTP ${r.response.status}, count=${r.body.users?.length}`);

  r = await json('/api/products');
  check('BASE-04', 'Catalogue', r.response.status === 200 && r.body.total > 0, `HTTP ${r.response.status}, total=${r.body.total}`);

  r = await json('/api/products?q=wireless');
  check('BASE-05', 'Search', r.response.status === 200 && Array.isArray(r.body.products), `HTTP ${r.response.status}, q=wireless count=${r.body.products?.length}`);

  r = await json('/api/products?category=Audio');
  check('BASE-06', 'Category filter', r.response.status === 200 && r.body.products.every((p) => p.category === 'Audio'), `HTTP ${r.response.status}, Audio count=${r.body.products?.length}`);

  r = await json('/api/recommendations', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ user_id: 'alex_chen', k: 6 }),
  });
  check('BASE-07', 'Recommendations', r.response.status === 200 && r.body.recommendations.length > 0, `HTTP ${r.response.status}, count=${r.body.recommendations?.length}, cacheHit=${r.body.cacheHit}`);

  r = await json('/api/recommendations', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ user_id: 'alex_chen', k: 3, categories: ['Audio'], interests: ['wireless'], maxPrice: 20000, minRating: 4 }),
  });
  check('BASE-08', 'Preference form', r.response.status === 200 && r.body.recommendations.every((x) => x.product.category === 'Audio'), `HTTP ${r.response.status}, count=${r.body.recommendations?.length}, applied=${JSON.stringify(r.body.appliedFilters)}`);

  r = await json('/api/feed/alex_chen');
  check('BASE-09', 'Feed', r.response.status === 200 && Array.isArray(r.body.popular), `HTTP ${r.response.status}, popular=${r.body.popular?.length}, recent=${r.body.recentlyViewed?.length}`);

  r = await json('/api/interactions/test_user');
  check('BASE-10', 'DB read', r.response.status === 200 && Array.isArray(r.body.interactions), `HTTP ${r.response.status}, count=${r.body.interactions?.length}`);

  r = await json('/api/interactions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ user_id: TEST_USER, product_id: 'prod-home-01', interaction_type: 'view', source: 'catalog' }),
  });
  check('BASE-11', 'DB write', r.response.status === 201, `HTTP ${r.response.status}, status=${r.body.status}`);

  r = await json(`/api/interactions/${TEST_USER}`, { method: 'DELETE' });
  check('BASE-12', 'DB delete', r.response.status === 200, `HTTP ${r.response.status}, status=${r.body.status}`);

  r = await json('/api/analytics?k=4');
  check('BASE-13', 'Analytics', r.response.status === 200 && typeof r.body.recommendationCtr === 'number', `HTTP ${r.response.status}, ctr=${r.body.recommendationCtr}`);

  r = await json('/api/recommendations/similar/prod-audio-01?k=3');
  check('BASE-14', 'Similar recommendations', r.response.status === 200 && Array.isArray(r.body.recommendations), `HTTP ${r.response.status}, count=${r.body.recommendations?.length}`);

  r = await json('/api/assistant', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: 'wireless headphones under 20000', userId: 'alex_chen', history: [] }),
  });
  check('BASE-15', 'Assistant', r.response.status === 200 && typeof r.body.reply === 'string', `HTTP ${r.response.status}, mode=${r.body.mode}, products=${r.body.products?.length}`);

  r = await json('/api/recommendations/popular?k=abc');
  check('BASE-16', 'Input validation bug', r.response.status === 400, `HTTP ${r.response.status}, error=${r.body.error ?? ''}`);

  r = await json('/api/interactions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ user_id: TEST_USER, product_id: '1', interaction_type: 'like', source: 'catalog' }),
  });
  check('BASE-17', 'Numeric item id bug', r.response.status === 201, `HTTP ${r.response.status} for product_id="1"`);

  r = await json('/api/recommendations/1');
  const r2 = await json('/api/recommendations/alex_chen');
  check('BASE-18', 'Numeric user alias bug', r.body.isNewUser === r2.body.isNewUser, `user 1 isNewUser=${r.body.isNewUser}, alex_chen isNewUser=${r2.body.isNewUser}`);

  const cors = await fetch(BASE + '/api/interactions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173' },
    body: '{"bad":',
  });
  check('BASE-19', 'CORS malformed JSON bug', cors.headers.get('access-control-allow-origin') !== null, `HTTP ${cors.status}, ACAO=${cors.headers.get('access-control-allow-origin')}`);
}

try {
  await main();
} catch (error) {
  failed += 1;
  console.log(`BASE-EXCEPTION | Harness | FAIL | ${error instanceof Error ? error.message : String(error)}`);
} finally {
  try {
    await json(`/api/interactions/${TEST_USER}`, { method: 'DELETE' });
  } catch {
    failed += 1;
    console.log('BASE-CLEANUP | DB delete | FAIL | Could not remove baseline test interactions');
  }
}

console.log(`TOTAL: ${passed} PASS, ${failed} FAIL`);
process.exitCode = failed === 0 ? 0 : 1;
