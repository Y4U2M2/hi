/*
# Deactivate stale marl-energy-v1 model row

1. Plain-English explanation
Training moved to a new model file format (`marl-energy-v2`, residual
architecture). The app's model loader deliberately rejects files stored in
any other format, so the one stored model (version 1, `marl-energy-v1`)
can never load again — it just produces a noisy browser console error on
every page load while the app silently falls back to built-in rules.

This migration marks that stale row inactive so it stays in the version
history (nothing is deleted, it can still be inspected) but is no longer
fetched as the "active" model. The row will be replaced by the next
marl-energy-v2 upload.

2. Changes
- `marl_models`: set `active = false` on rows whose stored weights are not
  the current `marl-energy-v2` format.

3. Security
- No policy, grant, or schema changes; existing RLS applies unchanged.
*/

UPDATE marl_models
SET active = false
WHERE weights->>'format' IS DISTINCT FROM 'marl-energy-v2'
  AND active = true;
