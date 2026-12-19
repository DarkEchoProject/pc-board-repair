export function boardDetailBucket(key) {
  return parseInt(key, 36) % 256;
}

export async function readBoardDetail(assets, key) {
  key = String(key).toLowerCase();
  if (!/^[a-z0-9]{1,7}$/.test(key)) return null;
  const bucket = boardDetailBucket(key).toString(16).padStart(2, "0");
  const response = await assets.fetch(new Request(`https://pcbrlab.com/data/board-details/${bucket}.json`));
  if (!response.ok) throw new Error("BoardView detail index unavailable");
  const records = await response.json();
  if (!records || typeof records !== "object" || Array.isArray(records)) {
    throw new Error("Invalid BoardView detail index");
  }
  return Object.hasOwn(records, key) ? records[key] : null;
}

export function lookupBoardDetail(env, key) {
  return env.lookupBoardDetail ? env.lookupBoardDetail(key) : readBoardDetail(env.ASSETS, key);
}
