/*
# Add base_rules column to marl_models

1. Plain-English explanation
The training page's version history should show, at a glance, which control
style each stored model version uses: the new "price-aware" rule base
(charge off-peak, hold through the day, discharge at peak) or the older
"legacy" champion rules. That fact lives inside the model file's JSON
(weights -> baseRules -> type), but reading entire multi-hundred-KB weight
blobs just to show a label would be wasteful. This migration stores the
label as a small text column on the version row itself.

2. Modified Tables
- `marl_models`: add `base_rules` (text, nullable) — the base-rules type
  recorded at publish time ("price-aware" or "legacy"). Nullable because
  previously published versions do not have it.

3. Security
- No policy changes; the existing table-level SELECT grant already covers
  the new column. RLS unchanged.

4. Important notes
- Existing rows are backfilled from their stored weights JSON so old
  versions display the same information as new ones.
*/

ALTER TABLE marl_models ADD COLUMN IF NOT EXISTS base_rules text;

UPDATE marl_models
SET base_rules = weights->'baseRules'->>'type'
WHERE base_rules IS NULL
  AND weights ? 'baseRules';
