const BASE_URL = (process.env.BASE_URL ?? 'http://localhost:3000').replace(/\/+$/, '');
const TEST_USER = 'day12_smoke_user';

let passed = 0;
let failed = 0;

async function request(path, init = {}) {
  const response = await fetch(`${BASE_URL}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init.headers ?? {}),
    },
  });
  const text = await response.text();
  let body = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = text;
  }
  return { status: response.status, body, headers: response.headers };
}

function check(id, moduleName, scenario, condition, detail) {
  if (condition) {
    passed += 1;
    console.log(`${id} | ${moduleName} | PASS | ${scenario} | ${detail}`);
  } else {
    failed += 1;
    console.log(`${id} | ${moduleName} | FAIL | ${scenario} | ${detail}`);
  }
}

async function main() {
  await request(`/api/recommendations/feedback/${encodeURIComponent(TEST_USER)}`, {
    method: 'DELETE',
  });

  const statsBefore = (await request('/api/recommendations/feedback/stats')).body;
  const recsBefore = (await request(`/api/recommendations/${encodeURIComponent(TEST_USER)}?k=6`)).body;
  const first = recsBefore.recommendations?.find(
    (item) => !item.breakdown?.feedbackAdjustment,
  ) ?? recsBefore.recommendations?.[0];
  const productId = first?.product?.id;
  check(
    'D12-API-01',
    'Feedback ranking',
    'Recommendations expose selectable product IDs',
    Boolean(productId),
    `productId=${productId ?? 'missing'}, existingAdjustment=${first?.breakdown?.feedbackAdjustment ?? 'none'}`,
  );
  if (!productId) return;

  const valid = await request('/api/recommendations/feedback', {
    method: 'POST',
    body: JSON.stringify({
      user_id: TEST_USER,
      product_id: productId,
      helpful: true,
      rating: 5,
      comment: 'Day 12 automated smoke test',
      source: 'recommended',
    }),
  });
  check(
    'D12-API-02',
    'Feedback API',
    'Valid feedback is stored',
    valid.status === 201 && valid.body?.status === 'saved',
    `HTTP ${valid.status}, status=${valid.body?.status}`,
  );

  const duplicate = await request('/api/recommendations/feedback', {
    method: 'POST',
    body: JSON.stringify({
      user_id: TEST_USER,
      product_id: productId,
      helpful: false,
    }),
  });
  check(
    'D12-API-03',
    'Feedback API',
    'Duplicate feedback is rejected',
    duplicate.status === 409,
    `HTTP ${duplicate.status}, error=${duplicate.body?.error ?? ''}`,
  );

  const invalidRating = await request('/api/recommendations/feedback', {
    method: 'POST',
    body: JSON.stringify({ user_id: TEST_USER, product_id: productId, helpful: true, rating: 6 }),
  });
  check(
    'D12-API-04',
    'Feedback API',
    'Out-of-range rating is rejected',
    invalidRating.status === 400,
    `HTTP ${invalidRating.status}, error=${invalidRating.body?.error ?? ''}`,
  );

  const missingHelpful = await request('/api/recommendations/feedback', {
    method: 'POST',
    body: JSON.stringify({ user_id: TEST_USER, product_id: productId, rating: 4 }),
  });
  check(
    'D12-API-05',
    'Feedback API',
    'Missing helpful flag is rejected',
    missingHelpful.status === 400,
    `HTTP ${missingHelpful.status}, error=${missingHelpful.body?.error ?? ''}`,
  );

  const byUser = (await request(`/api/recommendations/feedback/${encodeURIComponent(TEST_USER)}`)).body;
  check(
    'D12-API-06',
    'Feedback API',
    'Stored feedback can be read by user',
    byUser?.total === 1 && byUser.feedback?.[0]?.productId === productId,
    `total=${byUser?.total}, productId=${byUser?.feedback?.[0]?.productId}`,
  );

  const statsAfter = (await request('/api/recommendations/feedback/stats')).body;
  check(
    'D12-API-07',
    'Feedback analytics',
    'Stats reflect the new feedback',
    statsAfter?.total === statsBefore?.total + 1 && statsAfter?.helpful === statsBefore?.helpful + 1,
    `total ${statsBefore?.total}->${statsAfter?.total}, helpful ${statsBefore?.helpful}->${statsAfter?.helpful}`,
  );

  const recsAfter = (await request(`/api/recommendations/${encodeURIComponent(TEST_USER)}?k=6`)).body;
  const adjusted = recsAfter.recommendations?.find((item) => item.product?.id === productId);
  check(
    'D12-API-08',
    'Feedback ranking',
    'Helpful feedback produces an explainable positive adjustment',
    Boolean(adjusted?.breakdown?.feedbackAdjustment && adjusted.breakdown.feedbackAdjustment > 0),
    `adjustment=${adjusted?.breakdown?.feedbackAdjustment ?? 'missing'}, explanation=${adjusted?.explanation ?? ''}`,
  );

  const deleted = await request(`/api/recommendations/feedback/${encodeURIComponent(TEST_USER)}`, {
    method: 'DELETE',
  });
  check(
    'D12-API-09',
    'Feedback API',
    'Feedback can be reset for a user',
    deleted.status === 200 && deleted.body?.removed >= 1,
    `HTTP ${deleted.status}, removed=${deleted.body?.removed}`,
  );

  const statsCleaned = (await request('/api/recommendations/feedback/stats')).body;
  check(
    'D12-API-10',
    'Feedback analytics',
    'Cleanup restores original stats',
    statsCleaned?.total === statsBefore?.total,
    `total ${statsAfter?.total}->${statsCleaned?.total}`,
  );
}

try {
  await main();
} catch (error) {
  failed += 1;
  console.log(`D12-SMOKE | Setup | FAIL | Unexpected error | ${error instanceof Error ? error.message : String(error)}`);
} finally {
  try {
    await request(`/api/recommendations/feedback/${encodeURIComponent(TEST_USER)}`, {
      method: 'DELETE',
    });
  } catch {
    failed += 1;
    console.log('D12-CLEANUP | Feedback API | FAIL | Could not remove smoke-test feedback');
  }
}

console.log(`TOTAL: ${passed} PASS, ${failed} FAIL`);
process.exitCode = failed === 0 ? 0 : 1;
