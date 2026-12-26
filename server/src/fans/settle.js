export const buckets = ['0-5', '6-10', '11+'];
export function bucket(runs) {
  return buckets[runs <= 5 ? 0 : runs <= 10 ? 1 : 2];
}
export async function settle(db, id, runs) {
  await db.query(
    `UPDATE predictions SET points=CASE WHEN bucket=$2 THEN 10
    WHEN bucket='6-10' OR $2='6-10' THEN 3 ELSE 0 END WHERE over_id=$1 AND points IS NULL`,
    [id, bucket(runs)],
  );
}
